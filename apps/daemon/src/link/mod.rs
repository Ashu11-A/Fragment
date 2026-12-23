mod message;
mod socket;

use std::{
	collections::BTreeMap,
	convert::Infallible,
	num::NonZeroU64,
	sync::{Mutex, MutexGuard, PoisonError},
	time::Duration,
};

use anyhow::{Context, Result, bail, ensure};
use tokio::{
	select,
	sync::{
		self,
		mpsc::{self, Receiver, Sender, UnboundedReceiver, UnboundedSender},
		watch,
	},
	time::{Instant, interval_at, sleep, timeout},
};
use tracing::{info, warn};

pub use message::{Command, Reply};
use socket::Socket;

use crate::{
	config::Config,
	protocol::{
		ApiToDaemon, DaemonToApi, HelloResult, InstanceLog, InstanceStats, InstanceStatus,
		LogEvent, LogEventName, LogEventType, StatsEvent, StatsEventName, StatsEventType,
		StatusEvent, StatusEventName, StatusEventType,
	},
};

const HELLO_TIMEOUT: Duration = Duration::from_secs(10);
const PING_INTERVAL: Duration = Duration::from_secs(20);
const FIRST_WAIT: Duration = Duration::from_secs(1);
const LONGEST_WAIT: Duration = Duration::from_secs(30);
/// Messages of logs and stats that wait for the connection. Each can have almost 1 MB.
const TELEMETRY_QUEUE: usize = 8;

/// Connection to the API, always started by the node.
pub struct Link {
	address: String,
	token: String,
	commands: UnboundedSender<Command>,
	state: Mutex<State>,
	connected: watch::Sender<bool>,
	/// Unlike the outbox, it has a limit and makes the bots that print too much wait.
	telemetry: Sender<DaemonToApi>,
	queued: sync::Mutex<Receiver<DaemonToApi>>,
}

#[derive(Default)]
struct State {
	statuses: BTreeMap<NonZeroU64, InstanceStatus>,
	outbox: Option<UnboundedSender<DaemonToApi>>,
}

impl Link {
	pub fn new(config: Config) -> (Self, UnboundedReceiver<Command>) {
		let (commands, received) = mpsc::unbounded_channel();
		let (telemetry, queued) = mpsc::channel(TELEMETRY_QUEUE);
		let link = Self {
			// `http` becomes `ws` and `https` becomes `wss`.
			address: format!("{}/gateway/daemon", config.api.replacen("http", "ws", 1)),
			token: config.token,
			commands,
			state: Mutex::default(),
			connected: watch::Sender::new(false),
			telemetry,
			queued: sync::Mutex::new(queued),
		};
		(link, received)
	}

	/// Keeps the connection open, waiting longer after each failed attempt.
	pub async fn run(&self) -> Infallible {
		let mut wait = FIRST_WAIT;
		loop {
			let Err(error) = self.attempt(&mut wait).await;
			self.state().outbox = None;
			self.connected.send_replace(false);
			warn!("{error:#}. Nova tentativa em {} s", wait.as_secs());
			sleep(wait).await;
			wait = (wait * 2).min(LONGEST_WAIT);
		}
	}

	/// Sends the status of a bot now, if connected, and again after each `hello`.
	pub fn report(&self, status: InstanceStatus) {
		let mut state = self.state();
		if let Some(outbox) = &state.outbox {
			// A closed connection loses nothing: the next `hello` repeats the status.
			let _ = outbox.send(event(status.clone()));
		}
		state.statuses.insert(status.bot_id, status);
	}

	/// Waits for room in the queue, also without a connection: the lines stay in Docker until then.
	pub async fn log(&self, log: InstanceLog) {
		self.queue(LogEvent {
			data: log,
			name: LogEventName::InstanceLog,
			type_: LogEventType::Event,
		})
		.await;
	}

	/// Without a connection the measure is lost, because the API only wants the current one.
	pub async fn measure(&self, stats: InstanceStats) {
		if !*self.connected.borrow() {
			return;
		}
		self.queue(StatsEvent {
			data: stats,
			name: StatsEventName::InstanceStats,
			type_: StatsEventType::Event,
		})
		.await;
	}

	pub fn forget(&self, bot: NonZeroU64) {
		self.state().statuses.remove(&bot);
	}

	/// Waits for this much time of connection to the API. The time without it does not count.
	pub async fn connected_for(&self, mut remaining: Duration) {
		let mut connected = self.connected.subscribe();
		loop {
			// The sender lives as long as `self`, so these waits only end by the value.
			let _ = connected.wait_for(|connected| *connected).await;
			let start = Instant::now();
			let disconnection = connected.wait_for(|connected| !connected);
			if timeout(remaining, disconnection).await.is_err() {
				return;
			}
			remaining = remaining.saturating_sub(start.elapsed());
		}
	}

	async fn attempt(&self, wait: &mut Duration) -> Result<Infallible> {
		let (mut socket, hello) = timeout(HELLO_TIMEOUT, self.open())
			.await
			.context("A API não respondeu ao hello a tempo")??;
		*wait = FIRST_WAIT;
		info!(
			"Conectado à API, com {} bot(s) neste node",
			hello.instances.len()
		);
		let (outbox, mut pending) = mpsc::unbounded_channel();
		self.repeat(&outbox);
		self.deliver(Command::Sync(hello))?;
		self.connected.send_replace(true);

		let mut queued = self.queued.lock().await;
		let mut ping = interval_at(Instant::now() + PING_INTERVAL, PING_INTERVAL);
		let mut alive = true;
		loop {
			select! {
				received = socket.read() => {
					alive = true;
					if let Some(text) = received? {
						self.receive(&text, &outbox)?;
					}
				}
				Some(message) = pending.recv() => socket.send(&message).await?,
				Some(message) = queued.recv() => socket.send(&message).await?,
				_ = ping.tick() => {
					ensure!(alive, "A API parou de responder");
					alive = false;
					socket.ping().await?;
				}
			}
		}
	}

	async fn open(&self) -> Result<(Socket, HelloResult)> {
		let mut socket = Socket::connect(&self.address).await?;
		socket.send(&message::hello(&self.token)?).await?;
		let text = loop {
			if let Some(text) = socket.read().await? {
				break text;
			}
		};
		match message::accept(&text) {
			Ok(Ok(hello)) => Ok((socket, hello)),
			Ok(Err(refusal)) => {
				bail!(
					"A API recusou este node: {} ({})",
					*refusal.message,
					refusal.code
				)
			}
			Err(error) => {
				socket.refuse().await?;
				Err(error.context("Resposta do hello recusada"))
			}
		}
	}

	fn repeat(&self, outbox: &UnboundedSender<DaemonToApi>) {
		let mut state = self.state();
		for status in state.statuses.values() {
			let _ = outbox.send(event(status.clone()));
		}
		state.outbox = Some(outbox.clone());
	}

	fn receive(&self, text: &str, outbox: &UnboundedSender<DaemonToApi>) -> Result<()> {
		let reply = |id: &str| Reply::new(id, outbox.clone());
		match message::parse(text) {
			Ok(ApiToDaemon::Apply(request)) => {
				self.deliver(Command::Apply(request.params, reply(&request.id)))
			}
			Ok(ApiToDaemon::Remove(request)) => {
				self.deliver(Command::Remove(request.params, reply(&request.id)))
			}
			Ok(ApiToDaemon::Inspect(request)) => {
				self.deliver(Command::Inspect(request.params, reply(&request.id)))
			}
			Ok(ApiToDaemon::ReadyEvent(event)) => self.deliver(Command::Ready(event.data)),
			// The daemon asks nothing after `hello`.
			Ok(ApiToDaemon::Success(_) | ApiToDaemon::Failure(_)) => Ok(()),
			Err(error) => {
				warn!("Mensagem da API recusada: {error:#}");
				if let Some(id) = message::request_id(text) {
					reply(&id).invalid(&format!("{error:#}"));
				}
				Ok(())
			}
		}
	}

	async fn queue(&self, message: impl Into<DaemonToApi>) {
		// The receiver lives as long as `self`.
		let _ = self.telemetry.send(message.into()).await;
	}

	fn deliver(&self, command: Command) -> Result<()> {
		ensure!(
			self.commands.send(command).is_ok(),
			"O daemon está encerrando"
		);
		Ok(())
	}

	fn state(&self) -> MutexGuard<'_, State> {
		self.state.lock().unwrap_or_else(PoisonError::into_inner)
	}
}

fn event(status: InstanceStatus) -> DaemonToApi {
	StatusEvent {
		data: status,
		name: StatusEventName::InstanceStatus,
		type_: StatusEventType::Event,
	}
	.into()
}
