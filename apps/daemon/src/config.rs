use std::{
	fs::{self, OpenOptions, Permissions},
	io::Write,
	os::unix::fs::{OpenOptionsExt, PermissionsExt},
	path::Path,
};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

const FILE: &str = "daemon.toml";
const OWNER_ONLY: u32 = 0o600;

#[derive(Deserialize, Serialize)]
pub struct Config {
	pub api: String,
	pub token: String,
}

impl Config {
	pub fn read(folder: &Path) -> Result<Self> {
		let path = folder.join(FILE);
		let source = fs::read_to_string(&path).with_context(|| {
			format!(
				"Não foi possível ler {}; rode configure antes",
				path.display()
			)
		})?;
		toml::from_str(&source).with_context(|| format!("{} é inválido", path.display()))
	}

	pub fn write(&self, folder: &Path) -> Result<()> {
		let path = folder.join(FILE);
		self.save(&path)
			.with_context(|| format!("Não foi possível gravar {}", path.display()))
	}

	fn save(&self, path: &Path) -> Result<()> {
		let source = toml::to_string(self)?;
		if let Some(folder) = path.parent() {
			fs::create_dir_all(folder)?;
		}
		let mut file = OpenOptions::new()
			.write(true)
			.create(true)
			.truncate(true)
			.mode(OWNER_ONLY)
			.open(path)?;
		// `mode` only applies to a new file.
		file.set_permissions(Permissions::from_mode(OWNER_ONLY))?;
		file.write_all(source.as_bytes())?;
		Ok(())
	}
}
