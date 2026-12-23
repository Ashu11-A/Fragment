use anyhow::{Context, Result};
use bollard::{
	errors::Error,
	query_parameters::{CreateImageOptionsBuilder, InspectImageOptions},
};
use futures_util::TryStreamExt;
use tracing::info;

use super::Docker;

impl Docker {
	/// Downloads an image, unless this node already has that digest.
	pub(super) async fn pull(&self, image: &str) -> Result<()> {
		match self
			.client
			.inspect_image(image, None::<InspectImageOptions>)
			.await
		{
			Err(Error::DockerResponseServerError {
				status_code: 404, ..
			}) => {}
			found => {
				found.context("Não foi possível consultar a imagem")?;
				return Ok(());
			}
		}
		info!("Baixando a imagem {image}");
		let options = CreateImageOptionsBuilder::new().from_image(image).build();
		self.client
			.create_image(Some(options), None, None)
			.try_for_each(async |_| Ok(()))
			.await
			.context("Não foi possível baixar a imagem")
	}
}
