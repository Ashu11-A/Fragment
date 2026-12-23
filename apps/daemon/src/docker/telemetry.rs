use std::num::NonZeroU64;

use anyhow::{Context, Result};
use bollard::{
	container::LogOutput,
	query_parameters::{LogsOptionsBuilder, StatsOptionsBuilder},
};
use chrono::{DateTime, Utc};
use futures_util::{Stream, StreamExt, TryStreamExt, future::ready, pin_mut};

use super::{Docker, found, name};
use crate::protocol::{LogLine, LogLineStream};

/// What a running container has used.
pub struct Usage {
	/// Processor time since the start of the container.
	pub cpu_nanos: u64,
	pub memory_bytes: u64,
}

/// The last line known of each stream. Docker writes the two apart, so only the lines of the same
/// stream come in the order of their times.
#[derive(Clone, Copy)]
pub struct Position {
	stdout: DateTime<Utc>,
	stderr: DateTime<Utc>,
}

impl Position {
	pub fn now() -> Self {
		let now = Utc::now();
		Self {
			stdout: now,
			stderr: now,
		}
	}

	pub fn advance(&mut self, line: &LogLine) {
		match line.stream {
			LogLineStream::Stdout => self.stdout = line.at,
			LogLineStream::Stderr => self.stderr = line.at,
		}
	}

	fn precedes(&self, line: &LogLine) -> bool {
		line.at
			> match line.stream {
				LogLineStream::Stdout => self.stdout,
				LogLineStream::Stderr => self.stderr,
			}
	}
}

impl Docker {
	/// The console lines of a bot after a position, until its process ends. Docker cuts the lines at
	/// 16 KB, and each part comes as a line.
	pub fn logs(&self, bot: NonZeroU64, after: Position) -> impl Stream<Item = Result<LogLine>> {
		let options = LogsOptionsBuilder::new()
			.follow(true)
			.stdout(true)
			.stderr(true)
			.timestamps(true)
			// Docker filters by whole seconds here; the rest is filtered below.
			.since(after.stdout.min(after.stderr).timestamp() as i32)
			.build();
		self.client
			.logs(&name(bot), Some(options))
			.map(|output| found(output).context("Não foi possível ler o console"))
			.try_filter_map(move |output| {
				ready(Ok(output
					.and_then(|output| line(&output))
					.filter(|line| after.precedes(line))))
			})
	}

	/// What a bot uses now, or `None` when it is not running.
	pub async fn usage(&self, bot: NonZeroU64) -> Result<Option<Usage>> {
		let options = StatsOptionsBuilder::new()
			.stream(false)
			.one_shot(true)
			.build();
		let samples = self.client.stats(&name(bot), Some(options));
		pin_mut!(samples);
		let sample = found(samples.try_next().await).context("Não foi possível medir o bot")?;
		Ok(sample.flatten().and_then(|sample| {
			let memory = sample.memory_stats?;
			// The file cache goes away when memory is needed; `docker stats` does not count it either.
			let cache = memory
				.stats
				.and_then(|stats| stats.get("inactive_file").copied())
				.unwrap_or_default();
			Some(Usage {
				cpu_nanos: sample.cpu_stats?.cpu_usage?.total_usage?,
				memory_bytes: memory.usage?.saturating_sub(cache),
			})
		}))
	}
}

fn line(output: &LogOutput) -> Option<LogLine> {
	let (stream, message) = match output {
		LogOutput::StdOut { message } => (LogLineStream::Stdout, message),
		LogOutput::StdErr { message } => (LogLineStream::Stderr, message),
		LogOutput::StdIn { .. } | LogOutput::Console { .. } => return None,
	};
	let message = String::from_utf8_lossy(message);
	let (at, text) = message.split_once(' ')?;
	Some(LogLine {
		at: at.parse().ok()?,
		stream,
		text: text.strip_suffix('\n').unwrap_or(text).into(),
	})
}
