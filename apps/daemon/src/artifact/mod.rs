mod signature;

use std::{
	fs,
	num::NonZeroU64,
	path::{Path, PathBuf},
	time::Duration,
};

use anyhow::{Context, Result, ensure};
use reqwest::{Client, Url};

use crate::{
	config::Config,
	protocol::{HelloResultPublicKeysItem, InstanceSpec, PluginArtifact},
};

const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(120);

/// Plugin files of the bots of this node.
pub struct Artifacts {
	cache: PathBuf,
	plugins: PathBuf,
	api: Url,
	token: String,
	client: Client,
}

impl Artifacts {
	pub fn new(folder: &Path, config: &Config) -> Result<Self> {
		Ok(Self {
			cache: folder.join("cache"),
			plugins: folder.join("plugins"),
			api: Url::parse(&config.api).context("O endereço da API é inválido")?,
			token: config.token.clone(),
			client: Client::builder()
				.timeout(DOWNLOAD_TIMEOUT)
				.referer(false)
				.build()?,
		})
	}

	/// Writes the plugins of a generation and returns their folder, only after checking all of them.
	pub async fn install(
		&self,
		spec: &InstanceSpec,
		public_keys: &[HelloResultPublicKeysItem],
	) -> Result<PathBuf> {
		let mut files = Vec::new();
		for plugin in &spec.plugins {
			let content = self
				.obtain(plugin, public_keys)
				.await
				.with_context(|| format!("Plugin {} {}", *plugin.key, *plugin.version))?;
			files.push((&plugin.key, content));
		}
		let folder = self
			.plugins
			.join(spec.bot_id.to_string())
			.join(spec.generation.to_string());
		fs::create_dir_all(&folder)?;
		for (key, content) in files {
			fs::write(folder.join(format!("{}.js", **key)), content)?;
		}
		Ok(folder)
	}

	/// The content with this `sha256`. A cached file that no longer matches is downloaded again.
	pub async fn fetch(&self, url: &str, sha256: &str) -> Result<Vec<u8>> {
		let cached = self.cache.join(sha256);
		if let Ok(content) = fs::read(&cached)
			&& signature::sha256(&content) == sha256
		{
			return Ok(content);
		}
		let content = self
			.download(url)
			.await
			.context("Não foi possível baixar o arquivo")?;
		ensure!(
			signature::sha256(&content) == sha256,
			"O arquivo baixado não corresponde ao sha256"
		);
		fs::create_dir_all(&self.cache)?;
		fs::write(cached, &content)?;
		Ok(content)
	}

	/// The file with this `sha256`, for a container to read.
	pub async fn locate(&self, url: &str, sha256: &str) -> Result<PathBuf> {
		self.fetch(url, sha256).await?;
		Ok(self.cache.join(sha256).canonicalize()?)
	}

	/// Deletes the plugin folders of a bot, except those of `generations`.
	pub fn prune_plugins(&self, bot: NonZeroU64, generations: &[NonZeroU64]) -> Result<()> {
		let folder = self.plugins.join(bot.to_string());
		let used: Vec<_> = generations.iter().map(NonZeroU64::to_string).collect();
		for generation in unused(&folder, &used)? {
			fs::remove_dir_all(generation)?;
		}
		if used.is_empty() && folder.try_exists()? {
			fs::remove_dir(folder)?;
		}
		Ok(())
	}

	/// Deletes the cached files that none of `specs` has.
	pub fn prune_cache(&self, specs: &[InstanceSpec]) -> Result<()> {
		let used: Vec<_> = specs
			.iter()
			.flat_map(|spec| &spec.plugins)
			.map(|plugin| plugin.sha256.to_string())
			.collect();
		for file in unused(&self.cache, &used)? {
			fs::remove_file(file)?;
		}
		Ok(())
	}

	async fn obtain(
		&self,
		plugin: &PluginArtifact,
		public_keys: &[HelloResultPublicKeysItem],
	) -> Result<Vec<u8>> {
		ensure!(
			signature::is_valid(plugin, public_keys),
			"A assinatura não corresponde a nenhuma chave pública da API"
		);
		self.fetch(&plugin.url, &plugin.sha256).await
	}

	async fn download(&self, url: &str) -> Result<Vec<u8>> {
		let url = Url::parse(url)?;
		let mut request = self.client.get(url.clone());
		if url.origin() == self.api.origin() {
			// reqwest drops this header when a redirect leaves the origin.
			request = request.bearer_auth(&self.token);
		}
		let response = async { request.send().await?.error_for_status()?.bytes().await }
			.await
			// The address may carry a temporary permission, and the reason reaches the panel.
			.map_err(reqwest::Error::without_url)?;
		Ok(response.into())
	}
}

/// What a folder has besides the names in `used`. The folder only exists after the first plugin.
fn unused(folder: &Path, used: &[String]) -> Result<Vec<PathBuf>> {
	let mut paths = Vec::new();
	if !folder.try_exists()? {
		return Ok(paths);
	}
	for entry in fs::read_dir(folder)? {
		let entry = entry?;
		if !used.iter().any(|name| entry.file_name() == name.as_str()) {
			paths.push(entry.path());
		}
	}
	Ok(paths)
}
