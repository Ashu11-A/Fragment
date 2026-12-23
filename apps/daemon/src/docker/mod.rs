mod container;
mod event;
mod image;
mod inspection;
mod network;
mod previous;
mod telemetry;

use std::num::NonZeroU64;

use anyhow::{Context, Result};
use bollard::{errors::Error, models::VolumeCreateRequest, query_parameters::RemoveVolumeOptions};

pub use container::{Container, State};
pub use event::Ending;
use inspection::INSPECTION;
pub use telemetry::Position;

const PREFIX: &str = "fragment-bot-";

/// The only way to the Docker of this node.
pub struct Docker {
	client: bollard::Docker,
	/// Address of the API given to the bots.
	api: String,
}

impl Docker {
	pub async fn connect(api: &str) -> Result<Self> {
		let client = async {
			bollard::Docker::connect_with_defaults()?
				.negotiate_version()
				.await
		}
		.await
		.context("Não foi possível conectar ao Docker")?;
		let docker = Self {
			client,
			api: api.into(),
		};
		// Left by a daemon that ended in the middle of an inspection.
		docker.discard(INSPECTION).await?;
		Ok(docker)
	}

	/// Removes the container and the network of a bot. Its data goes only when `delete_data` says so.
	pub async fn remove(&self, bot: NonZeroU64, delete_data: bool) -> Result<()> {
		let name = name(bot);
		self.stop(bot).await?;
		for container in [&next(bot), &previous(bot), &copier(bot), &name] {
			self.discard(container).await?;
		}
		unless(404, self.client.remove_network(&name).await)
			.context("Não foi possível remover a rede")?;
		if delete_data {
			let removal = self
				.client
				.remove_volume(&name, None::<RemoveVolumeOptions>);
			unless(404, removal.await).context("Não foi possível apagar os dados")?;
		}
		Ok(())
	}

	/// Creates what survives the recreation of the container, if missing.
	async fn prepare(&self, bot: NonZeroU64) -> Result<()> {
		self.create_network(bot).await?;
		self.client
			.create_volume(VolumeCreateRequest {
				name: Some(name(bot)),
				..Default::default()
			})
			.await
			.context("Não foi possível criar o volume")?;
		Ok(())
	}
}

/// Name of the container, the network and the volume of a bot.
fn name(bot: NonZeroU64) -> String {
	format!("{PREFIX}{bot}")
}

/// Name of a container that waits for the current one to stop.
fn next(bot: NonZeroU64) -> String {
	format!("{}-next", name(bot))
}

/// Name of the container of the generation to return to, while the current one is not confirmed.
fn previous(bot: NonZeroU64) -> String {
	format!("{}-previous", name(bot))
}

/// Name of the short-lived container that copies the database of a bot.
fn copier(bot: NonZeroU64) -> String {
	format!("{}-copy", name(bot))
}

/// `None` when Docker does not know what was asked for.
fn found<T>(result: Result<T, Error>) -> Result<Option<T>, Error> {
	match result {
		Err(Error::DockerResponseServerError {
			status_code: 404, ..
		}) => Ok(None),
		other => other.map(Some),
	}
}

/// Accepts the answer of Docker that means there was nothing to do.
fn unless<T>(status: u16, result: Result<T, Error>) -> Result<(), Error> {
	match result {
		Err(Error::DockerResponseServerError { status_code, .. }) if status_code == status => {
			Ok(())
		}
		other => other.map(drop),
	}
}
