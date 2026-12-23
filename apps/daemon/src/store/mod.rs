use std::{
	fs::{self, OpenOptions},
	num::NonZeroU64,
	os::unix::fs::OpenOptionsExt,
	path::Path,
};

use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, params};

use crate::protocol::InstanceSpec;

/// The position of each migration, from 1, is its version, kept in `user_version`.
const MIGRATIONS: &[&str] = &[include_str!("migrations/1_instance.sql")];

/// What the daemon knows about each bot without asking the API.
pub struct Store {
	connection: Connection,
}

impl Store {
	pub fn open(folder: &Path) -> Result<Self> {
		let path = folder.join("daemon.db");
		Self::prepare(&path).with_context(|| format!("Não foi possível abrir {}", path.display()))
	}

	/// The spec that the API wants for each bot.
	pub fn list(&self) -> Result<Vec<InstanceSpec>> {
		let mut statement = self
			.connection
			.prepare("SELECT wanted FROM instance ORDER BY bot_id")?;
		let mut rows = statement.query([])?;
		let mut specs = Vec::new();
		while let Some(row) = rows.next()? {
			specs.push(serde_json::from_str(&row.get::<_, String>(0)?)?);
		}
		Ok(specs)
	}

	/// The spec that the API wants for a bot, or `None` after its removal.
	pub fn find(&self, bot: NonZeroU64) -> Result<Option<InstanceSpec>> {
		let wanted: Option<String> = self
			.connection
			.query_row(
				"SELECT wanted FROM instance WHERE bot_id = ?1",
				[key(bot)],
				|row| row.get(0),
			)
			.optional()?;
		Ok(wanted.map(|spec| serde_json::from_str(&spec)).transpose()?)
	}

	pub fn want(&self, spec: &InstanceSpec) -> Result<()> {
		self.connection.execute(
			"INSERT INTO instance (bot_id, wanted) VALUES (?1, ?2)
			ON CONFLICT (bot_id) DO UPDATE SET wanted = excluded.wanted",
			params![key(spec.bot_id), serde_json::to_string(spec)?],
		)?;
		Ok(())
	}

	/// Records that a generation received `instance.ready`.
	pub fn confirm(&self, spec: &InstanceSpec) -> Result<()> {
		self.connection.execute(
			"UPDATE instance SET confirmed = ?2 WHERE bot_id = ?1",
			params![key(spec.bot_id), key(spec.generation)],
		)?;
		Ok(())
	}

	pub fn is_confirmed(&self, bot: NonZeroU64, generation: NonZeroU64) -> Result<bool> {
		Ok(self
			.connection
			.prepare("SELECT 1 FROM instance WHERE bot_id = ?1 AND confirmed = ?2")?
			.exists(params![key(bot), key(generation)])?)
	}

	/// Records that a generation failed and must not be tried again.
	pub fn fail(&self, spec: &InstanceSpec, reason: &str) -> Result<()> {
		self.connection.execute(
			"UPDATE instance SET failed = ?2, reason = ?3 WHERE bot_id = ?1",
			params![key(spec.bot_id), key(spec.generation), reason],
		)?;
		Ok(())
	}

	/// Why this generation failed, or `None` when it can be tried.
	pub fn failure(&self, spec: &InstanceSpec) -> Result<Option<String>> {
		Ok(self
			.connection
			.query_row(
				"SELECT reason FROM instance WHERE bot_id = ?1 AND failed = ?2",
				params![key(spec.bot_id), key(spec.generation)],
				|row| row.get(0),
			)
			.optional()?)
	}

	pub fn forget(&self, bot: NonZeroU64) -> Result<()> {
		self.connection
			.execute("DELETE FROM instance WHERE bot_id = ?1", [key(bot)])?;
		Ok(())
	}

	fn prepare(path: &Path) -> Result<Self> {
		if let Some(folder) = path.parent() {
			fs::create_dir_all(folder)?;
		}
		// The specs hold bot credentials, and SQLite would create the file readable by everyone.
		OpenOptions::new()
			.append(true)
			.create(true)
			.mode(0o600)
			.open(path)?;
		let mut connection = Connection::open(path)?;
		connection.pragma_update(None, "journal_mode", "WAL")?;
		let current: u32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
		for (version, migration) in (1u32..)
			.zip(MIGRATIONS)
			.filter(|(version, _)| *version > current)
		{
			let transaction = connection.transaction()?;
			transaction.execute_batch(migration)?;
			transaction.pragma_update(None, "user_version", version)?;
			transaction.commit()?;
		}
		Ok(Self { connection })
	}
}

/// SQLite integers are signed; the protocol keeps ids below 2^53.
fn key(id: NonZeroU64) -> i64 {
	id.get().cast_signed()
}
