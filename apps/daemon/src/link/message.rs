use std::{fs, num::NonZeroU64, thread};

use anyhow::{Context, Result, bail, ensure};
use serde::Deserialize;
use serde_json::Value;
use tokio::sync::mpsc::UnboundedSender;

use crate::protocol::{
	ApiToDaemon, DaemonToApi, Failure, FailureId, FailureType, Hello, HelloMethod, HelloParams,
	HelloResult, HelloType, InspectParams, InstanceReady, InstanceSpec, ProtocolError,
	ProtocolErrorCode, RemoveParams, Success, SuccessType,
};

/// Same value as `PROTOCOL_VERSION` in packages/protocol/src/common.ts.
const PROTOCOL_VERSION: NonZeroU64 = NonZeroU64::MIN;

/// What the API asks of this node.
pub enum Command {
	/// Every bot this node must have, received at each connection.
	Sync(HelloResult),
	Apply(InstanceSpec, Reply),
	Remove(RemoveParams, Reply),
	Inspect(InspectParams, Reply),
	Ready(InstanceReady),
}

/// Answer to one request, tied to the connection that asked: another one would not know the id.
pub struct Reply {
	id: String,
	outbox: UnboundedSender<DaemonToApi>,
}

impl Reply {
	pub(super) fn new(id: &str, outbox: UnboundedSender<DaemonToApi>) -> Self {
		Self {
			id: id.into(),
			outbox,
		}
	}

	pub fn success(self, result: Value) {
		let id = self.id.parse().expect("request ids are not empty");
		self.send(Success {
			id,
			result,
			type_: SuccessType::Response,
		});
	}

	pub fn failure(self, reason: &str) {
		self.refuse(ProtocolErrorCode::Failed, reason);
	}

	pub(super) fn invalid(self, reason: &str) {
		self.refuse(ProtocolErrorCode::InvalidMessage, reason);
	}

	fn refuse(self, code: ProtocolErrorCode, reason: &str) {
		let id = self.id.parse().expect("request ids are not empty");
		let message = reason.parse().expect("reasons are not empty");
		self.send(Failure {
			id,
			error: ProtocolError { code, message },
			type_: FailureType::Response,
		});
	}

	fn send(&self, message: impl Into<DaemonToApi>) {
		// Without the connection nobody waits for the answer.
		let _ = self.outbox.send(message.into());
	}
}

pub fn hello(token: &str) -> Result<DaemonToApi> {
	Ok(Hello {
		id: "hello".parse()?,
		method: HelloMethod::Hello,
		params: HelloParams {
			protocol_version: PROTOCOL_VERSION,
			daemon_version: env!("CARGO_PKG_VERSION").parse()?,
			credential: token.parse()?,
			memory_mb: memory()?,
			cpu: thread::available_parallelism()?.get() as f64,
		},
		type_: HelloType::Request,
	}
	.into())
}

/// Reads the answer to `hello`: the outer error is an invalid message, the inner one a refusal.
pub fn accept(text: &str) -> Result<Result<HelloResult, ProtocolError>> {
	let result = match serde_json::from_str(text)? {
		ApiToDaemon::Success(success) => success.result,
		ApiToDaemon::Failure(failure) => return Ok(Err(failure.error)),
		_ => bail!("a API enviou outra mensagem antes da resposta"),
	};
	let hello: HelloResult = serde_json::from_value(result)?;
	ensure!(!hello.public_keys.is_empty(), "publicKeys está vazio");
	hello.instances.iter().try_for_each(check)?;
	Ok(Ok(hello))
}

pub fn parse(text: &str) -> Result<ApiToDaemon> {
	let message = serde_json::from_str(text)?;
	if let ApiToDaemon::Apply(request) = &message {
		check(&request.params)?;
	}
	Ok(message)
}

pub fn request_id(text: &str) -> Option<FailureId> {
	#[derive(Deserialize)]
	struct Request {
		id: FailureId,
	}
	serde_json::from_str::<Request>(text)
		.ok()
		.map(|request| request.id)
}

/// The generated types lose the numeric limits of the schema. JSON has no infinity or NaN, and
/// serde_json already refuses a number too large for `f64`.
fn check(spec: &InstanceSpec) -> Result<()> {
	ensure!(
		spec.cpu > 0.0,
		"cpu do bot {} precisa ser maior que zero: {}",
		spec.bot_id,
		spec.cpu
	);
	Ok(())
}

fn memory() -> Result<NonZeroU64> {
	let source = fs::read_to_string("/proc/meminfo")?;
	let kilobytes: u64 = source
		.lines()
		.find_map(|line| line.strip_prefix("MemTotal:")?.strip_suffix("kB"))
		.context("/proc/meminfo não informa MemTotal")?
		.trim()
		.parse()?;
	NonZeroU64::new(kilobytes / 1024).context("/proc/meminfo informa MemTotal zerado")
}
