use std::sync::Arc;

use anyhow::Result;
use clap::Parser;
use fragment_daemon::{
	artifact::Artifacts,
	cli::{Cli, Command as Action},
	config::Config,
	docker::Docker,
	instance::Instances,
	link::Link,
	store::Store,
};
use rustls::crypto::aws_lc_rs;
use tokio::select;

#[tokio::main]
async fn main() -> Result<()> {
	tracing_subscriber::fmt().init();
	let cli = Cli::parse();
	match cli.command {
		Action::Configure { api, token } => Config { api, token }.write(&cli.config_dir),
		Action::Run => {
			// rustls refuses to choose when two dependencies bring different providers.
			let _ = aws_lc_rs::default_provider().install_default();
			let config = Config::read(&cli.config_dir)?;
			let store = Store::open(&cli.data_dir)?;
			let docker = Docker::connect(&config.api).await?;
			let artifacts = Artifacts::new(&cli.data_dir, &config)?;
			let (link, commands) = Link::new(config);
			let link = Arc::new(link);
			let instances = Arc::new(Instances::new(docker, artifacts, link.clone(), store));
			select! {
				never = link.run() => match never {},
				never = instances.supervise() => match never {},
				result = instances.obey(commands) => result,
			}
		}
	}
}
