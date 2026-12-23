use std::path::PathBuf;

use clap::{Parser, Subcommand};

/// Mantém os bots do Fragment neste node.
#[derive(Parser)]
#[command(name = "fragment-daemon", version)]
pub struct Cli {
	/// Pasta do daemon.toml
	#[arg(long, global = true, default_value = "/etc/fragment")]
	pub config_dir: PathBuf,

	/// Pasta do daemon.db e dos arquivos dos bots
	#[arg(long, global = true, default_value = "/var/lib/fragment")]
	pub data_dir: PathBuf,

	#[command(subcommand)]
	pub command: Command,
}

#[derive(Subcommand)]
pub enum Command {
	/// Grava o endereço da API e o token deste node
	Configure {
		/// Endereço da API, que os containers dos bots também precisam alcançar
		#[arg(long, value_parser = address)]
		api: String,

		/// Token mostrado na criação do node
		#[arg(long)]
		token: String,
	},
	/// Conecta à API e mantém os bots
	Run,
}

fn address(value: &str) -> Result<String, String> {
	if !value.starts_with("http://") && !value.starts_with("https://") {
		return Err("o endereço precisa começar com http:// ou https://".into());
	}
	Ok(value.trim_end_matches('/').into())
}
