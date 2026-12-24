use std::{num::NonZeroU64, path::Path};

use anyhow::{Context, Result};
use bollard::{
	errors::Error,
	models::{
		ContainerCreateBody, ContainerState, HostConfig, HostConfigLogConfig, Mount, MountType,
		RestartPolicy, RestartPolicyNameEnum,
	},
	query_parameters::{
		CreateContainerOptionsBuilder, InspectContainerOptions, RemoveContainerOptionsBuilder,
		RenameContainerOptionsBuilder, StartContainerOptions, StopContainerOptions,
		WaitContainerOptions,
	},
};
use futures_util::TryStreamExt;

use super::{Docker, found, name, next, unless};
use crate::protocol::InstanceSpec;

pub(super) const GENERATION: &str = "fragment.generation";
/// User `bun` of apps/bot/Dockerfile, the owner of `/data`.
pub(super) const USER: &str = "1000:1000";
pub(super) const DATA: &str = "/data";
const PLUGINS: &str = "/plugins";
pub(super) const PROCESSES: i64 = 256;
const ATTEMPTS: i64 = 5;
pub(super) const MEBIBYTE: i64 = 1024 * 1024;
const NANOS_PER_CPU: f64 = 1e9;

/// The current container of a bot.
pub struct Container {
	pub id: Option<String>,
	pub generation: Option<NonZeroU64>,
	pub state: State,
	restarts: i64,
	pub exit_code: i64,
	out_of_memory: bool,
}

#[derive(PartialEq, Eq)]
pub enum State {
	Running,
	/// The process failed, and Docker starts it again soon.
	Restarting,
	/// Docker does not start it again.
	Ended,
}

impl Container {
	/// Why the process is not running.
	pub fn ending(&self) -> String {
		let mut reason = if self.out_of_memory {
			"O bot passou do limite de memória".to_owned()
		} else {
			format!("O processo do bot terminou com o código {}", self.exit_code)
		};
		if self.state == State::Ended && self.restarts > 0 {
			reason += &format!(" e não voltou após {} tentativas", self.restarts);
		}
		reason
	}
}

impl From<&ContainerState> for State {
	fn from(state: &ContainerState) -> Self {
		// Docker also gives `running` to a container that waits to be restarted.
		if state.restarting == Some(true) {
			Self::Restarting
		} else if state.running == Some(true) {
			Self::Running
		} else {
			Self::Ended
		}
	}
}

impl Docker {
	pub async fn find(&self, bot: NonZeroU64) -> Result<Option<Container>> {
		self.inspect(&name(bot)).await
	}

	pub(super) async fn inspect(&self, container: &str) -> Result<Option<Container>> {
		let inspection = self
			.client
			.inspect_container(container, None::<InspectContainerOptions>)
			.await;
		let Some(container) =
			found(inspection).context("Não foi possível consultar o container")?
		else {
			return Ok(None);
		};
		let state = container.state.unwrap_or_default();
		let labels = container.config.and_then(|config| config.labels);
		Ok(Some(Container {
			id: container.id,
			generation: labels.and_then(|labels| labels.get(GENERATION)?.parse().ok()),
			restarts: container.restart_count.unwrap_or_default(),
			exit_code: state.exit_code.unwrap_or_default(),
			out_of_memory: state.oom_killed.unwrap_or_default(),
			state: State::from(&state),
		}))
	}

	/// Downloads the image and creates the container of a generation, still beside the current one
	/// and not started.
	pub async fn create(&self, spec: &InstanceSpec, plugins: &Path) -> Result<()> {
		let name = name(spec.bot_id);
		let next = next(spec.bot_id);
		self.pull(&spec.image).await?;
		self.prepare(spec.bot_id).await?;
		// Left by a daemon that ended in the middle of an update.
		self.discard(&next).await?;
		let options = CreateContainerOptionsBuilder::new().name(&next).build();
		self.client
			.create_container(Some(options), self.body(spec, plugins, name)?)
			.await
			.context("Não foi possível criar o container")?;
		Ok(())
	}

	pub(super) async fn rename(&self, container: &str, name: &str) -> Result<()> {
		let options = RenameContainerOptionsBuilder::new().name(name).build();
		self.client
			.rename_container(container, options)
			.await
			.context("Não foi possível renomear o container")
	}

	pub async fn start(&self, bot: NonZeroU64) -> Result<()> {
		self.client
			.start_container(&name(bot), None::<StartContainerOptions>)
			.await
			.context("Não foi possível iniciar o container")?;
		Ok(())
	}

	/// Starts a short-lived container and waits for its end. An exit code other than 0 is an error.
	pub(super) async fn complete(&self, container: &str) -> Result<(), Error> {
		self.client
			.start_container(container, None::<StartContainerOptions>)
			.await?;
		self.client
			.wait_container(container, None::<WaitContainerOptions>)
			.try_for_each(async |_| Ok(()))
			.await
	}

	pub async fn stop(&self, bot: NonZeroU64) -> Result<()> {
		let container = name(bot);
		let stop = self
			.client
			.stop_container(&container, None::<StopContainerOptions>);
		unless(404, stop.await).context("Não foi possível parar o container")
	}

	pub(super) async fn discard(&self, container: &str) -> Result<()> {
		let options = RemoveContainerOptionsBuilder::new().force(true).build();
		let removal = self.client.remove_container(container, Some(options));
		unless(404, removal.await).context("Não foi possível remover o container")
	}

	fn body(
		&self,
		spec: &InstanceSpec,
		plugins: &Path,
		name: String,
	) -> Result<ContainerCreateBody> {
		let memory = i64::try_from(spec.memory_mb.get())?
			.checked_mul(MEBIBYTE)
			.context("memoryMb é grande demais")?;
		let plugins = plugins
			.canonicalize()?
			.to_str()
			.context("O caminho da pasta de dados não é UTF-8")?
			.to_owned();
		Ok(ContainerCreateBody {
			image: Some(spec.image.to_string()),
			user: Some(USER.into()),
			env: Some(vec![
				format!("FRAGMENT_API_URL={}", self.api),
				format!("FRAGMENT_CREDENTIAL={}", *spec.credential),
				format!("FRAGMENT_DATA_DIR={DATA}"),
			]),
			labels: Some([(GENERATION.into(), spec.generation.to_string())].into()),
			host_config: Some(HostConfig {
				memory: Some(memory),
				// The same value as the memory leaves no swap; without it Docker doubles the limit.
				memory_swap: Some(memory),
				nano_cpus: Some((spec.cpu * NANOS_PER_CPU) as i64),
				pids_limit: Some(PROCESSES),
				readonly_rootfs: Some(true),
				cap_drop: Some(vec!["ALL".into()]),
				security_opt: Some(vec!["no-new-privileges".into()]),
				network_mode: Some(name.clone()),
				log_config: Some(log_limit()),
				restart_policy: Some(RestartPolicy {
					name: Some(RestartPolicyNameEnum::ON_FAILURE),
					maximum_retry_count: Some(ATTEMPTS),
				}),
				mounts: Some(vec![
					Mount {
						typ: Some(MountType::VOLUME),
						source: Some(name),
						target: Some(DATA.into()),
						..Default::default()
					},
					Mount {
						typ: Some(MountType::BIND),
						source: Some(plugins),
						target: Some(PLUGINS.into()),
						read_only: Some(true),
						..Default::default()
					},
				]),
				..Default::default()
			}),
			..Default::default()
		})
	}
}

/// A plugin that prints without stopping does not fill the disk of the node.
pub(super) fn log_limit() -> HostConfigLogConfig {
	HostConfigLogConfig {
		typ: Some("json-file".into()),
		config: Some(
			[
				("max-size".into(), "1m".into()),
				("max-file".into(), "2".into()),
			]
			.into(),
		),
	}
}
