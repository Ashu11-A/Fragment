use std::path::Path;

use anyhow::{Context, Result, anyhow, bail, ensure};
use bollard::{
	errors::Error,
	models::{ContainerCreateBody, HostConfig, HostConfigLogConfig, Mount, MountType},
	query_parameters::{CreateContainerOptionsBuilder, LogsOptionsBuilder},
};
use futures_util::TryStreamExt;
use tokio::time::{Instant, timeout_at};

use super::{
	Docker,
	container::{DATA, MEBIBYTE, PROCESSES, USER},
};
use crate::protocol::Manifest;

/// Only one inspection runs at a time, so what an interrupted daemon left is found by this name.
pub(super) const INSPECTION: &str = "fragment-inspection";
/// Prints, in the last line, a `Result` in the format of serde.
const SCRIPT: &str = include_str!("inspection.js");
const PLUGIN: &str = "/plugin.js";
const MEMORY: i64 = 512 * MEBIBYTE;
const NANO_CPUS: i64 = 1_000_000_000;
/// The plugin controls this text, and the answer has to fit in one message to the API.
const LONGEST_OUTCOME: usize = 256 * 1024;

impl Docker {
	/// Runs `inspect()` of the SDK on a plugin file, in a container that has nothing but that file and
	/// does not outlive this call.
	pub async fn inspect_plugin(
		&self,
		image: &str,
		file: &Path,
		deadline: Instant,
	) -> Result<Manifest> {
		timeout_at(deadline, self.pull(image)).await??;
		self.discard(INSPECTION).await?;
		let options = CreateContainerOptionsBuilder::new()
			.name(INSPECTION)
			.build();
		// Outside the limit: Docker could still create the container after an interrupted request.
		self.client
			.create_container(Some(options), body(image, file)?)
			.await
			.context("Não foi possível criar o container da inspeção")?;
		let outcome = timeout_at(deadline, self.outcome()).await;
		self.discard(INSPECTION).await?;
		outcome?
	}

	async fn outcome(&self) -> Result<Manifest> {
		match self.complete(INSPECTION).await {
			Err(Error::DockerContainerWaitError { code, .. }) => {
				bail!("O plugin encerrou a inspeção com o código {code}")
			}
			completion => completion.context("Não foi possível executar a inspeção")?,
		}
		let options = LogsOptionsBuilder::new().stdout(true).build();
		let output = self
			.client
			.logs(INSPECTION, Some(options))
			.map_ok(|output| output.into_bytes().to_vec())
			.try_concat()
			.await
			.context("Não foi possível ler o resultado da inspeção")?;
		let last = output
			.trim_ascii_end()
			.rsplit(|byte| *byte == b'\n')
			.next()
			.unwrap_or_default();
		ensure!(
			last.len() <= LONGEST_OUTCOME,
			"O manifesto do plugin é grande demais"
		);
		serde_json::from_slice::<Result<Manifest, String>>(last)
			.context("O plugin não devolveu um manifesto válido")?
			.map_err(|reason| anyhow!("O plugin falhou na inspeção: {reason}"))
	}
}

fn body(image: &str, file: &Path) -> Result<ContainerCreateBody> {
	let file = file
		.to_str()
		.context("O caminho da pasta de dados não é UTF-8")?;
	Ok(ContainerCreateBody {
		image: Some(image.into()),
		user: Some(USER.into()),
		cmd: Some(vec![
			"bun".into(),
			"-e".into(),
			SCRIPT.into(),
			PLUGIN.into(),
		]),
		host_config: Some(HostConfig {
			memory: Some(MEMORY),
			memory_swap: Some(MEMORY),
			nano_cpus: Some(NANO_CPUS),
			pids_limit: Some(PROCESSES),
			readonly_rootfs: Some(true),
			cap_drop: Some(vec!["ALL".into()]),
			security_opt: Some(vec!["no-new-privileges".into()]),
			network_mode: Some("none".into()),
			// Replaces the volume that the image declares, which would outlive the container.
			tmpfs: Some([(DATA.into(), "size=16m".into())].into()),
			// A plugin that prints without stopping does not fill the disk of the node.
			log_config: Some(HostConfigLogConfig {
				typ: Some("json-file".into()),
				config: Some(
					[
						("max-size".into(), "1m".into()),
						("max-file".into(), "2".into()),
					]
					.into(),
				),
			}),
			mounts: Some(vec![Mount {
				typ: Some(MountType::BIND),
				source: Some(file.into()),
				target: Some(PLUGIN.into()),
				read_only: Some(true),
				..Default::default()
			}]),
			..Default::default()
		}),
		..Default::default()
	})
}
