use std::time::Duration;

use anyhow::{Context, Error, Result, anyhow, bail};
use futures_util::{SinkExt, StreamExt};
use tokio::{net::TcpStream, time::timeout};
use tokio_tungstenite::{
	MaybeTlsStream, WebSocketStream, connect_async_with_config,
	tungstenite::{
		self, Bytes, Message, Utf8Bytes,
		protocol::{CloseFrame, WebSocketConfig, frame::coding::CloseCode},
	},
};

use crate::protocol::{DaemonToApi, ProtocolErrorCode};

/// Same value as `MAX_MESSAGE_BYTES` in packages/protocol/src/common.ts.
const MAX_MESSAGE_BYTES: usize = 1024 * 1024;
const SEND_TIMEOUT: Duration = Duration::from_secs(20);
const REFUSED: CloseCode = CloseCode::Library(4000);

pub struct Socket(WebSocketStream<MaybeTlsStream<TcpStream>>);

impl Socket {
	pub async fn connect(address: &str) -> Result<Self> {
		let limits = WebSocketConfig::default()
			.max_message_size(Some(MAX_MESSAGE_BYTES))
			.max_frame_size(Some(MAX_MESSAGE_BYTES));
		let (stream, _) = connect_async_with_config(address, Some(limits), true)
			.await
			.map_err(|error| anyhow!("Não foi possível conectar à API: {error}"))?;
		Ok(Self(stream))
	}

	/// The next text message, or `None` for a control frame.
	pub async fn read(&mut self) -> Result<Option<Utf8Bytes>> {
		match self.0.next().await {
			Some(Ok(Message::Text(text))) => Ok(Some(text)),
			Some(Ok(Message::Close(Some(frame)))) => {
				bail!(
					"A API encerrou a conexão: {} ({})",
					frame.reason,
					frame.code
				)
			}
			Some(Ok(Message::Close(None))) | None => bail!("A API encerrou a conexão"),
			Some(Ok(_)) => Ok(None),
			Some(Err(error)) => Err(dropped(error)),
		}
	}

	pub async fn send(&mut self, message: &DaemonToApi) -> Result<()> {
		self.write(Message::text(serde_json::to_string(message)?))
			.await
	}

	pub async fn ping(&mut self) -> Result<()> {
		self.write(Message::Ping(Bytes::new())).await
	}

	/// Closes telling the API that its message was invalid, as it does with the daemon.
	pub async fn refuse(&mut self) -> Result<()> {
		self.write(Message::Close(Some(CloseFrame {
			code: REFUSED,
			reason: ProtocolErrorCode::InvalidMessage.to_string().into(),
		})))
		.await
	}

	/// Without the limit, a dead connection with a full buffer would hold the ping back.
	async fn write(&mut self, message: Message) -> Result<()> {
		timeout(SEND_TIMEOUT, self.0.send(message))
			.await
			.context("A API parou de receber")?
			.map_err(dropped)
	}
}

/// The text of these errors already includes their source, so chaining would print it twice.
fn dropped(error: tungstenite::Error) -> Error {
	anyhow!("A conexão com a API caiu: {error}")
}
