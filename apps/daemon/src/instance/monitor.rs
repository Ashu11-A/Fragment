use std::{num::NonZeroU64, pin::pin, sync::Arc, time::Duration};

use anyhow::Result;
use futures_util::{StreamExt, TryStreamExt};
use tokio::{
	join,
	sync::Notify,
	task::AbortHandle,
	time::{Instant, MissedTickBehavior, interval, sleep, sleep_until, timeout_at},
};
use tracing::warn;

use crate::{
	docker::{Docker, Position},
	link::Link,
	protocol::{InstanceLog, InstanceStats, LogLine},
};

const STATS_INTERVAL: Duration = Duration::from_secs(5);
/// Also the shortest time between two batches, so that a bot that prints without stopping does not
/// take the connection from the others.
const BATCH_INTERVAL: Duration = Duration::from_millis(500);
/// A batch passes this size by one line at most, and so stays below `MAX_MESSAGE_BYTES`: Docker cuts
/// the lines at 16 KB, which JSON can make 6 times larger.
const BATCH_BYTES: usize = 512 * 1024;
const RETRY: Duration = Duration::from_secs(5);
const BYTES_PER_MEBIBYTE: f64 = 1024.0 * 1024.0;

/// Sends the console and the use of one bot to the API, in all its containers, until it is dropped.
pub struct Monitor {
	wake: Arc<Notify>,
	task: AbortHandle,
}

impl Monitor {
	/// Lines printed before this call are not sent.
	pub fn start(docker: Arc<Docker>, link: Arc<Link>, bot: NonZeroU64) -> Self {
		let wake = Arc::new(Notify::new());
		let changed = wake.clone();
		let start = Position::now();
		let feed = Feed { docker, link, bot };
		let task = tokio::spawn(async move {
			join!(feed.follow(start, &changed), feed.measure());
		});
		Self {
			wake,
			task: task.abort_handle(),
		}
	}

	/// Looks for new lines, because the container started or ended.
	pub fn wake(&self) {
		self.wake.notify_one();
	}
}

impl Drop for Monitor {
	fn drop(&mut self) {
		self.task.abort();
	}
}

struct Feed {
	docker: Arc<Docker>,
	link: Arc<Link>,
	bot: NonZeroU64,
}

impl Feed {
	async fn follow(&self, mut sent: Position, changed: &Notify) {
		loop {
			changed.notified().await;
			while let Err(error) = self.forward(&mut sent).await {
				warn!("O console do bot {} foi interrompido: {error:#}", self.bot);
				sleep(RETRY).await;
			}
		}
	}

	/// Sends the lines after `sent` until the process ends. An error repeats only what was not sent.
	async fn forward(&self, sent: &mut Position) -> Result<()> {
		let mut lines = pin!(self.docker.logs(self.bot, *sent).fuse());
		while let Some(first) = lines.try_next().await? {
			let deadline = Instant::now() + BATCH_INTERVAL;
			let mut size = length(&first)?;
			let mut last = *sent;
			last.advance(&first);
			let mut batch = vec![first];
			while size < BATCH_BYTES
				&& let Ok(next) = timeout_at(deadline, lines.try_next()).await
			{
				let Some(line) = next? else { break };
				size += length(&line)?;
				last.advance(&line);
				batch.push(line);
			}
			self.link
				.log(InstanceLog {
					bot_id: self.bot,
					lines: batch,
				})
				.await;
			*sent = last;
			sleep_until(deadline).await;
		}
		Ok(())
	}

	/// 100% is one whole processor.
	async fn measure(&self) {
		let mut ticks = interval(STATS_INTERVAL);
		ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
		let mut previous = None;
		loop {
			ticks.tick().await;
			let usage = match self.docker.usage(self.bot).await {
				Ok(usage) => usage,
				Err(error) => {
					warn!("O uso do bot {} não foi medido: {error:#}", self.bot);
					continue;
				}
			};
			let now = Instant::now();
			let total = usage.as_ref().map_or(0, |usage| usage.cpu_nanos);
			let Some((before, at)) = previous.replace((total, now)) else {
				continue;
			};
			if let Some(usage) = usage {
				// A container that started after the last measure counts from zero.
				let spent = total.checked_sub(before).unwrap_or(total);
				let elapsed = now.duration_since(at).as_nanos();
				self.link
					.measure(InstanceStats {
						bot_id: self.bot,
						cpu_percent: spent as f64 / elapsed as f64 * 100.0,
						memory_mb: usage.memory_bytes as f64 / BYTES_PER_MEBIBYTE,
					})
					.await;
			}
		}
	}
}

/// Size of a line inside the message.
fn length(line: &LogLine) -> Result<usize> {
	Ok(serde_json::to_string(line)?.len() + 1)
}
