use std::num::NonZeroU64;

use anyhow::{Context, Result};
use bollard::{
	models::{ContainerCreateBody, HostConfig, Mount, MountType},
	query_parameters::CreateContainerOptionsBuilder,
};
use tracing::warn;

use super::{
	Docker,
	container::{DATA, USER},
	copier, name, next, previous,
};
use crate::protocol::InstanceSpec;

// The copy stays in the volume of the bot, beside the database.
const COPY: &str = "rm -rf .previous && mkdir .previous || exit 1
for file in bot.db bot.db-wal bot.db-shm; do
	[ ! -e $file ] || cp -p $file .previous/ || exit 1
done";
/// A `-wal` left by the new generation would be applied over the restored database.
const RESTORE: &str = "rm -f bot.db bot.db-wal bot.db-shm || exit 1
for file in bot.db bot.db-wal bot.db-shm; do
	[ ! -e .previous/$file ] || cp -p .previous/$file . || exit 1
done";
const DROP: &str = "rm -rf .previous";

/// The previous container is set aside only after the copy of its database is complete, and it goes
/// before the copy does. If it is removed by hand, the `daemon.db` still knows that the copy is
/// complete. So a copy left by another update is never restored.
impl Docker {
	pub async fn has_previous(&self, bot: NonZeroU64) -> Result<bool> {
		Ok(self.inspect(&previous(bot)).await?.is_some())
	}

	/// The generations of the containers that a bot has: the current one and the one to return to.
	pub async fn generations(&self, bot: NonZeroU64) -> Result<Vec<NonZeroU64>> {
		let mut generations = Vec::new();
		for container in [name(bot), previous(bot)] {
			let container = self.inspect(&container).await?;
			generations.extend(container.and_then(|container| container.generation));
		}
		Ok(generations)
	}

	/// Starts the created container in the place of the current one, if there is still one.
	pub async fn replace(&self, bot: NonZeroU64) -> Result<()> {
		self.discard(&name(bot)).await?;
		self.rename(&next(bot), &name(bot)).await?;
		self.start(bot).await
	}

	/// Keeps a copy of the database of a bot that is not running.
	pub async fn copy(&self, spec: &InstanceSpec) -> Result<()> {
		self.run(spec, COPY)
			.await
			.context("Não foi possível copiar o banco de dados")
	}

	/// Keeps the current container, already stopped and with its database copied.
	pub async fn set_aside(&self, bot: NonZeroU64) -> Result<()> {
		self.rename(&name(bot), &previous(bot)).await
	}

	/// Discards the current generation and restores the copy of the database. It can be repeated
	/// until the previous generation starts.
	pub async fn restore(&self, spec: &InstanceSpec) -> Result<()> {
		self.discard(&name(spec.bot_id)).await?;
		self.run(spec, RESTORE)
			.await
			.context("Não foi possível restaurar o banco de dados")
	}

	/// Starts the previous generation in its place, or answers `false` when its container is gone.
	pub async fn bring_back(&self, bot: NonZeroU64) -> Result<bool> {
		self.discard(&next(bot)).await?;
		if self.has_previous(bot).await? {
			self.rename(&previous(bot), &name(bot)).await?;
		}
		if self.find(bot).await?.is_none() {
			return Ok(false);
		}
		self.start(bot).await?;
		Ok(true)
	}

	/// Deletes the way back, no longer needed: the previous container and the copy of the database.
	pub async fn settle(&self, spec: &InstanceSpec) -> Result<()> {
		self.discard(&previous(spec.bot_id)).await?;
		self.drop_copy(spec).await;
		Ok(())
	}

	/// What stays after an error only takes space: the next copy replaces it.
	async fn drop_copy(&self, spec: &InstanceSpec) {
		if let Err(error) = self.run(spec, DROP).await {
			let bot = spec.bot_id;
			warn!("A cópia do banco de dados do bot {bot} não foi apagada: {error:#}");
		}
	}

	/// Runs a script in the data folder of a bot, in a short-lived container of the image of `spec`,
	/// which has to be in this node.
	async fn run(&self, spec: &InstanceSpec, script: &str) -> Result<()> {
		let container = copier(spec.bot_id);
		// Left by a daemon that ended in the middle of a script.
		self.discard(&container).await?;
		let options = CreateContainerOptionsBuilder::new()
			.name(&container)
			.build();
		let body = ContainerCreateBody {
			image: Some(spec.image.to_string()),
			user: Some(USER.into()),
			working_dir: Some(DATA.into()),
			entrypoint: Some(vec!["sh".into(), "-c".into()]),
			cmd: Some(vec![script.into()]),
			host_config: Some(HostConfig {
				readonly_rootfs: Some(true),
				cap_drop: Some(vec!["ALL".into()]),
				network_mode: Some("none".into()),
				mounts: Some(vec![Mount {
					typ: Some(MountType::VOLUME),
					source: Some(name(spec.bot_id)),
					target: Some(DATA.into()),
					..Default::default()
				}]),
				..Default::default()
			}),
			..Default::default()
		};
		self.client.create_container(Some(options), body).await?;
		let outcome = self.complete(&container).await;
		self.discard(&container).await?;
		Ok(outcome?)
	}
}
