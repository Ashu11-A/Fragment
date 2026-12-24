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
const MIGRATIONS: &[&str] = &[
	include_str!("migrations/1_instance.sql"),
	include_str!("migrations/2_working.sql"),
];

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
		self.specs("SELECT wanted FROM instance ORDER BY bot_id")
	}

	/// Every spec that may still need its files: a container can be created again from any of them.
	pub fn in_use(&self) -> Result<Vec<InstanceSpec>> {
		self.specs(
			"SELECT wanted FROM instance
			UNION SELECT started FROM instance WHERE started IS NOT NULL
			UNION SELECT fallback FROM instance WHERE fallback IS NOT NULL",
		)
	}

	fn specs(&self, query: &str) -> Result<Vec<InstanceSpec>> {
		let mut statement = self.connection.prepare(query)?;
		let mut rows = statement.query([])?;
		let mut specs = Vec::new();
		while let Some(row) = rows.next()? {
			specs.push(serde_json::from_str(&row.get::<_, String>(0)?)?);
		}
		Ok(specs)
	}

	/// The spec that the API wants for a bot, or `None` after its removal.
	pub fn find(&self, bot: NonZeroU64) -> Result<Option<InstanceSpec>> {
		self.spec("SELECT wanted FROM instance WHERE bot_id = ?1", bot)
	}

	pub fn want(&self, spec: &InstanceSpec) -> Result<()> {
		self.connection.execute(
			"INSERT INTO instance (bot_id, wanted) VALUES (?1, ?2)
			ON CONFLICT (bot_id) DO UPDATE SET wanted = excluded.wanted",
			params![key(spec.bot_id), serde_json::to_string(spec)?],
		)?;
		Ok(())
	}

	/// Records the generation that takes the place of the current one.
	pub fn begin(&self, spec: &InstanceSpec) -> Result<()> {
		self.connection.execute(
			"UPDATE instance SET started = ?2 WHERE bot_id = ?1",
			params![key(spec.bot_id), serde_json::to_string(spec)?],
		)?;
		Ok(())
	}

	/// Records the generation to return to when the next one fails.
	pub fn keep(&self, bot: NonZeroU64, generation: NonZeroU64) -> Result<()> {
		// After a failure, this generation is already in `fallback`, and not in `started`.
		self.connection.execute(
			"UPDATE instance SET fallback = started
			WHERE bot_id = ?1 AND json_extract(started, '$.generation') = ?2",
			params![key(bot), key(generation)],
		)?;
		Ok(())
	}

	/// The spec of the last container created from the wanted one, or `None` while the bot is stopped.
	pub fn started(&self, bot: NonZeroU64) -> Result<Option<InstanceSpec>> {
		self.spec("SELECT started FROM instance WHERE bot_id = ?1", bot)
	}

	/// The spec of the generation to return to when the wanted one fails.
	pub fn fallback(&self, bot: NonZeroU64) -> Result<Option<InstanceSpec>> {
		self.spec("SELECT fallback FROM instance WHERE bot_id = ?1", bot)
	}

	fn spec(&self, query: &str, bot: NonZeroU64) -> Result<Option<InstanceSpec>> {
		let spec: Option<String> = self
			.connection
			.query_row(query, [key(bot)], |row| row.get(0))
			.optional()?
			.flatten();
		Ok(spec.map(|spec| serde_json::from_str(&spec)).transpose()?)
	}

	/// Records whether the volume has a complete copy of the database that is still to be restored.
	pub fn set_copied(&self, bot: NonZeroU64, copied: bool) -> Result<()> {
		self.connection.execute(
			"UPDATE instance SET copied = ?2 WHERE bot_id = ?1",
			params![key(bot), copied],
		)?;
		Ok(())
	}

	pub fn is_copied(&self, bot: NonZeroU64) -> Result<bool> {
		Ok(self
			.connection
			.prepare("SELECT 1 FROM instance WHERE bot_id = ?1 AND copied")?
			.exists([key(bot)])?)
	}

	/// Records that a stopped bot has no container and no copy. The last generation that worked stays
	/// as the one to return to, for a new version that starts next.
	pub fn stop(&self, bot: NonZeroU64) -> Result<()> {
		self.connection.execute(
			"UPDATE instance SET started = NULL, copied = 0, fallback = CASE
				WHEN json_extract(started, '$.generation') = confirmed THEN started
				ELSE fallback
			END WHERE bot_id = ?1",
			[key(bot)],
		)?;
		Ok(())
	}

	/// Records that a generation received `instance.ready`, and so has no older one to return to.
	pub fn confirm(&self, spec: &InstanceSpec) -> Result<()> {
		self.connection.execute(
			"UPDATE instance SET confirmed = ?2, fallback = NULL, copied = 0 WHERE bot_id = ?1",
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
