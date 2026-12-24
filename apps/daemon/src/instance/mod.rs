mod monitor;

use std::{
	collections::HashMap,
	convert::Infallible,
	num::NonZeroU64,
	sync::{Arc, Mutex, MutexGuard, PoisonError},
	time::Duration,
};

use anyhow::{Context, Result, anyhow, bail};
use futures_util::TryStreamExt;
use monitor::Monitor;
use serde_json::Value;
use tokio::{
	pin,
	sync::{self, OwnedMutexGuard, mpsc::UnboundedReceiver},
	time::{Instant, error::Elapsed, sleep, timeout_at},
};
use tracing::{info, warn};

use crate::{
	artifact::Artifacts,
	docker::{Container, Docker, Ending, State},
	link::{Command, Link},
	protocol::{
		HelloResult, HelloResultPublicKeysItem, InspectParams, InstanceSpec, InstanceSpecState,
		InstanceStatus, InstanceStatusState, Manifest,
	},
	store::Store,
};

/// Time of connection to the API that a new generation has to receive `instance.ready`.
const CONFIRMATION: Duration = Duration::from_secs(60);
const INSPECTION: Duration = Duration::from_secs(30);
/// Wait before looking for a Docker that stopped answering.
const DOCKER_WAIT: Duration = Duration::from_secs(5);

/// Makes the Docker of this node match what the API wants of each bot.
pub struct Instances {
	docker: Arc<Docker>,
	artifacts: Artifacts,
	link: Arc<Link>,
	store: Mutex<Store>,
	public_keys: Mutex<Vec<HelloResultPublicKeysItem>>,
	/// One lock per bot: operations of the same bot wait for each other, never for another bot.
	turns: Mutex<HashMap<NonZeroU64, Arc<sync::Mutex<()>>>>,
	monitors: Mutex<HashMap<NonZeroU64, Monitor>>,
	/// One inspection at a time, whatever the number of plugins sent.
	inspection: sync::Mutex<()>,
}

impl Instances {
	pub fn new(docker: Docker, artifacts: Artifacts, link: Arc<Link>, store: Store) -> Self {
		Self {
			docker: Arc::new(docker),
			artifacts,
			link,
			store: Mutex::new(store),
			public_keys: Mutex::default(),
			turns: Mutex::default(),
			monitors: Mutex::default(),
			inspection: sync::Mutex::default(),
		}
	}

	/// Keeps the state of the bots known, also after Docker itself restarts.
	pub async fn supervise(self: &Arc<Self>) -> Infallible {
		loop {
			let Err(error) = self.listen().await;
			warn!("{error:#}. Nova tentativa em {} s", DOCKER_WAIT.as_secs());
			sleep(DOCKER_WAIT).await;
		}
	}

	async fn listen(self: &Arc<Self>) -> Result<Infallible> {
		let changes = self.docker.changes().await?;
		self.resume()?;
		pin!(changes);
		while let Some(change) = changes.try_next().await? {
			if let Some(monitor) = lock(&self.monitors).get(&change.bot) {
				monitor.wake();
			}
			self.run(change.bot, move |instances, spec| {
				instances.observe(spec, change.ending)
			});
		}
		bail!("O Docker encerrou o envio de eventos")
	}

	/// Starts the stopped bots that should be running, without waiting for the API. Docker does not
	/// do it after a restart of its own.
	fn resume(self: &Arc<Self>) -> Result<()> {
		let known = lock(&self.store).list()?;
		for spec in known {
			self.monitor(spec.bot_id);
			self.run(spec.bot_id, Self::revive);
		}
		Ok(())
	}

	pub async fn obey(self: &Arc<Self>, mut commands: UnboundedReceiver<Command>) -> Result<()> {
		while let Some(command) = commands.recv().await {
			match command {
				Command::Sync(hello) => self.sync(hello)?,
				Command::Apply(spec, reply) => {
					self.adopt(&spec)?;
					reply.success(Value::Null);
				}
				Command::Remove(params, reply) => {
					let instances = self.clone();
					tokio::spawn(async move {
						match instances.remove(params.bot_id, params.delete_data).await {
							Ok(()) => reply.success(Value::Null),
							Err(error) => reply.failure(&format!("{error:#}")),
						}
					});
				}
				Command::Inspect(params, reply) => {
					let instances = self.clone();
					tokio::spawn(async move {
						let manifest = instances.inspect(params).await;
						match manifest.and_then(|manifest| Ok(serde_json::to_value(manifest)?)) {
							Ok(manifest) => reply.success(manifest),
							Err(error) => reply.failure(&format!("{error:#}")),
						}
					});
				}
				Command::Ready(ready) => self.run(ready.bot_id, move |instances, spec| {
					instances.confirm(spec, ready.generation)
				}),
			}
		}
		Ok(())
	}

	fn sync(self: &Arc<Self>, hello: HelloResult) -> Result<()> {
		*lock(&self.public_keys) = hello.public_keys;
		let known = lock(&self.store).list()?;
		for spec in known {
			let bot = spec.bot_id;
			if hello.instances.iter().any(|spec| spec.bot_id == bot) {
				continue;
			}
			let instances = self.clone();
			tokio::spawn(async move {
				if let Err(error) = instances.remove(bot, false).await {
					warn!("Bot {bot} não foi removido: {error:#}");
				}
			});
		}
		hello.instances.iter().try_for_each(|spec| self.adopt(spec))
	}

	fn adopt(self: &Arc<Self>, spec: &InstanceSpec) -> Result<()> {
		lock(&self.store).want(spec)?;
		self.monitor(spec.bot_id);
		self.run(spec.bot_id, Self::reconcile);
		Ok(())
	}

	/// Runs a step in the turn of the bot, with the spec wanted by then: a newer one may have
	/// arrived during the wait, or the bot may have been removed.
	fn run<S, F>(self: &Arc<Self>, bot: NonZeroU64, step: S)
	where
		S: FnOnce(Arc<Self>, InstanceSpec) -> F + Send + 'static,
		F: Future<Output = Result<()>> + Send + 'static,
	{
		let instances = self.clone();
		tokio::spawn(async move {
			let _turn = instances.turn(bot).await;
			let wanted = lock(&instances.store).find(bot);
			let spec = match wanted {
				Ok(Some(spec)) => spec,
				Ok(None) => return,
				Err(error) => return warn!("Bot {bot} não pôde ser lido do daemon.db: {error:#}"),
			};
			if let Err(error) = step(instances.clone(), spec.clone()).await {
				let reason = format!("{error:#}");
				warn!("Bot {bot} falhou: {reason}");
				instances.report(&spec, InstanceStatusState::Failed, Some(reason));
			}
		});
	}

	async fn revive(self: Arc<Self>, spec: InstanceSpec) -> Result<()> {
		let current = self.docker.find(spec.bot_id).await?;
		if let Some(reason) = self.failure(&spec, current.as_ref()).await? {
			return self.fall_back(&spec, reason).await;
		}
		if spec.state == InstanceSpecState::Stopped {
			return Ok(());
		}
		let Some(container) = current else {
			return self.reconcile(spec).await;
		};
		// An older generation still serves while the update to the wanted one is not possible.
		let is_wanted = container.generation == Some(spec.generation);
		if container.state == State::Ended {
			if is_wanted {
				self.report(&spec, InstanceStatusState::Starting, None);
			}
			self.docker.start(spec.bot_id).await?;
			info!("Bot {} iniciado de novo", spec.bot_id);
		}
		if !is_wanted {
			// The next `hello` does the update.
			return Ok(());
		}
		self.watch(&spec);
		self.observe(spec, None).await
	}

	/// Reports the state in which the container is by now, and the end that brought it there. A
	/// container removed by hand is created again.
	async fn observe(self: Arc<Self>, spec: InstanceSpec, ending: Option<Ending>) -> Result<()> {
		let Some(mut container) = self.docker.find(spec.bot_id).await? else {
			if spec.state == InstanceSpecState::Stopped {
				return Ok(());
			}
			return self.reconcile(spec).await;
		};
		// The previous generation, back after a failure, does not hide that the wanted one failed.
		if container.generation != Some(spec.generation) {
			return Ok(());
		}
		match container.state {
			State::Running => {
				// Docker may restart the process before this step, and forgets how it ended.
				if let Some(ending) = ending
					&& container.id == Some(ending.container)
				{
					container.exit_code = ending.exit_code;
					self.report(
						&spec,
						InstanceStatusState::Starting,
						Some(container.ending()),
					);
				}
				self.report(&spec, InstanceStatusState::Running, None);
			}
			State::Restarting => {
				self.report(
					&spec,
					InstanceStatusState::Starting,
					Some(container.ending()),
				);
			}
			State::Ended if self.is_on_trial(&spec, spec.generation).await? => {
				let reason = format!("{}. O bot voltou à versão anterior", container.ending());
				return self.fail(&spec, reason).await;
			}
			State::Ended => {
				let reason = container.ending();
				warn!("Bot {} falhou: {reason}", spec.bot_id);
				self.report(&spec, InstanceStatusState::Failed, Some(reason));
			}
		}
		Ok(())
	}

	async fn reconcile(self: Arc<Self>, spec: InstanceSpec) -> Result<()> {
		let bot = spec.bot_id;
		let current = self.docker.find(bot).await?;
		if spec.state == InstanceSpecState::Stopped {
			// Without a container there is nothing to start by mistake; the data is in the volume.
			// An interrupted update may have left only the previous one.
			self.docker.remove(bot, false).await?;
			if current.is_some() {
				info!("Bot {bot} parado");
			}
			self.report(&spec, InstanceStatusState::Stopped, None);
			return Ok(());
		}
		if let Some(reason) = self.failure(&spec, current.as_ref()).await? {
			return self.fall_back(&spec, reason).await;
		}
		if let Some(container) = &current
			&& container.generation == Some(spec.generation)
		{
			if container.state == State::Running {
				self.report(&spec, InstanceStatusState::Running, None);
			}
			return Ok(());
		}
		self.report(&spec, InstanceStatusState::Pulling, None);
		let public_keys = lock(&self.public_keys).clone();
		let plugins = self.artifacts.install(&spec, &public_keys).await?;
		self.docker.create(&spec, &plugins).await?;
		if let Some(generation) = current.as_ref().and_then(|current| current.generation)
			&& self.is_confirmed(bot, generation)?
		{
			// The way back of a confirmed generation may have survived a Docker error, with old data.
			self.docker.settle(&spec).await?;
		}
		self.docker.stop(bot).await?;
		// The API trusts this order: from here on, only the new generation can be connected.
		self.report(&spec, InstanceStatusState::Starting, None);
		if let Err(error) = self.docker.replace(&spec).await {
			if current.is_none() {
				return Err(error);
			}
			return self.fail(&spec, format!("{error:#}")).await;
		}
		info!("Bot {bot} iniciado na geração {}", spec.generation);
		self.report(&spec, InstanceStatusState::Running, None);
		self.watch(&spec);
		Ok(())
	}

	/// Judges a started generation when its time to be confirmed ends.
	fn watch(self: &Arc<Self>, spec: &InstanceSpec) {
		let instances = self.clone();
		let (bot, generation) = (spec.bot_id, spec.generation);
		tokio::spawn(async move {
			instances.link.connected_for(CONFIRMATION).await;
			instances.run(bot, move |instances, spec| {
				instances.expire(spec, generation)
			});
		});
	}

	async fn confirm(self: Arc<Self>, spec: InstanceSpec, generation: NonZeroU64) -> Result<()> {
		if self.is_on_trial(&spec, generation).await? {
			lock(&self.store).confirm(&spec)?;
			// The bot is healthy: what is left behind goes in the next update.
			if let Err(error) = self.docker.settle(&spec).await {
				warn!("Bot {} manteve a versão anterior: {error:#}", spec.bot_id);
			}
			info!("Bot {} confirmado na geração {generation}", spec.bot_id);
		}
		self.clean(spec.bot_id).await;
		Ok(())
	}

	async fn expire(self: Arc<Self>, spec: InstanceSpec, generation: NonZeroU64) -> Result<()> {
		if !self.is_on_trial(&spec, generation).await? {
			return Ok(());
		}
		let reason = format!(
			"A nova versão não confirmou o início em {} s. O bot voltou à versão anterior",
			CONFIRMATION.as_secs()
		);
		self.fail(&spec, reason).await
	}

	/// Whether this generation is the current one, waits for its confirmation and has a previous one
	/// to return to. The first one of a bot has none, and stays running even if it is not confirmed.
	async fn is_on_trial(&self, spec: &InstanceSpec, generation: NonZeroU64) -> Result<bool> {
		let bot = spec.bot_id;
		let container = self.docker.find(bot).await?;
		Ok(spec.generation == generation
			&& !self.is_confirmed(bot, generation)?
			&& container.is_some_and(|container| container.generation == Some(generation))
			&& self.docker.has_previous(bot).await?)
	}

	/// The failure is saved first, so that a daemon interrupted here continues the way back.
	async fn fail(self: &Arc<Self>, spec: &InstanceSpec, reason: String) -> Result<()> {
		warn!("Bot {} falhou: {reason}", spec.bot_id);
		lock(&self.store).fail(spec, &reason)?;
		self.fall_back(spec, reason).await
	}

	/// The API learns of the failure before the previous generation connects, and so does not take
	/// its `ready` for the one of the new generation.
	async fn fall_back(self: &Arc<Self>, spec: &InstanceSpec, reason: String) -> Result<()> {
		self.report(spec, InstanceStatusState::Failed, Some(reason));
		self.docker.roll_back(spec).await?;
		self.clean(spec.bot_id).await;
		Ok(())
	}

	fn is_confirmed(&self, bot: NonZeroU64, generation: NonZeroU64) -> Result<bool> {
		lock(&self.store).is_confirmed(bot, generation)
	}

	/// Why the wanted generation gave its place to an older one. Without an older one to return to,
	/// the wanted one is tried again.
	async fn failure(
		&self,
		spec: &InstanceSpec,
		current: Option<&Container>,
	) -> Result<Option<String>> {
		let is_older =
			current.is_some_and(|container| container.generation != Some(spec.generation));
		if !is_older && !self.docker.has_previous(spec.bot_id).await? {
			return Ok(None);
		}
		lock(&self.store).failure(spec)
	}

	/// Deletes the plugins that no container of the bot uses and the cached files that no bot wants.
	/// What stays after an error only takes space: the next clean-up deletes it.
	async fn clean(self: &Arc<Self>, bot: NonZeroU64) {
		let generations = self.docker.generations(bot).await;
		if let Err(error) = generations.and_then(|used| self.artifacts.prune_plugins(bot, &used)) {
			warn!("Os plugins antigos do bot {bot} não foram apagados: {error:#}");
		}
		let instances = self.clone();
		// The bot does not wait for a running inspection, which reads its file from the cache.
		tokio::spawn(async move {
			let _turn = instances.inspection.lock().await;
			// Locked until the end: a spec that arrives now downloads its files after the deletion.
			let store = lock(&instances.store);
			let known = store.list();
			if let Err(error) = known.and_then(|specs| instances.artifacts.prune_cache(&specs)) {
				warn!("Os arquivos sem uso do cache não foram apagados: {error:#}");
			}
		});
	}

	/// Describes a plugin file. The message does not say the image, so it is the one of the bots of
	/// this node.
	async fn inspect(&self, params: InspectParams) -> Result<Manifest> {
		let _turn = self.inspection.lock().await;
		let known = lock(&self.store).list()?;
		let image = &known
			.last()
			.context(
				"Este node ainda não tem nenhum bot, e por isso não tem a imagem que inspeciona plugins",
			)?
			.image;
		let deadline = Instant::now() + INSPECTION;
		let work = async {
			let file =
				timeout_at(deadline, self.artifacts.locate(&params.url, &params.sha256)).await??;
			self.docker.inspect_plugin(image, &file, deadline).await
		};
		work.await.map_err(|error: anyhow::Error| {
			if error.is::<Elapsed>() {
				return anyhow!("A inspeção passou do limite de {} s", INSPECTION.as_secs());
			}
			error
		})
	}

	fn monitor(&self, bot: NonZeroU64) {
		lock(&self.monitors)
			.entry(bot)
			.or_insert_with(|| Monitor::start(self.docker.clone(), self.link.clone(), bot))
			.wake();
	}

	async fn remove(self: &Arc<Self>, bot: NonZeroU64, delete_data: bool) -> Result<()> {
		let _turn = self.turn(bot).await;
		self.docker.remove(bot, delete_data).await?;
		lock(&self.store).forget(bot)?;
		self.link.forget(bot);
		lock(&self.monitors).remove(&bot);
		self.clean(bot).await;
		info!("Bot {bot} removido");
		Ok(())
	}

	async fn turn(&self, bot: NonZeroU64) -> OwnedMutexGuard<()> {
		let turn = lock(&self.turns).entry(bot).or_default().clone();
		turn.lock_owned().await
	}

	fn report(&self, spec: &InstanceSpec, state: InstanceStatusState, reason: Option<String>) {
		self.link.report(InstanceStatus {
			bot_id: spec.bot_id,
			generation: spec.generation,
			reason,
			state,
		});
	}
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
	mutex.lock().unwrap_or_else(PoisonError::into_inner)
}
