use std::{collections::HashMap, num::NonZeroU64};

use anyhow::{Context, Result};
use bollard::{models::EventMessage, query_parameters::EventsOptionsBuilder};
use chrono::Utc;
use futures_util::{Stream, TryStreamExt, future::ready};

use super::{Docker, PREFIX, container::GENERATION};

/// A container of a bot that started, ended or was removed.
pub struct Change {
	pub bot: NonZeroU64,
	/// `None` when it started or was removed.
	pub ending: Option<Ending>,
}

pub struct Ending {
	pub container: String,
	pub exit_code: i64,
}

impl Docker {
	/// Each container of a bot that starts, ends or is removed from this call on. A Docker that does not answer
	/// is an error here, and not in the stream.
	pub async fn changes(&self) -> Result<impl Stream<Item = Result<Change>>> {
		let since = Utc::now().format("%s%.9f").to_string();
		self.client.ping().await.context("O Docker não respondeu")?;
		let filters = HashMap::from([
			("type", vec!["container"]),
			("event", vec!["start", "die", "destroy"]),
			("label", vec![GENERATION]),
		]);
		let options = EventsOptionsBuilder::new()
			.since(&since)
			.filters(&filters)
			.build();
		Ok(self
			.client
			.events(Some(options))
			.err_into()
			.try_filter_map(|event| ready(Ok(change(event)))))
	}
}

/// The containers set aside or not started yet have a suffix in the name, and are nobody's current one.
fn change(event: EventMessage) -> Option<Change> {
	let actor = event.actor?;
	let attributes = actor.attributes?;
	let bot = attributes.get("name")?.strip_prefix(PREFIX)?.parse().ok()?;
	// Only `die` has this attribute.
	let ending = match attributes.get("exitCode") {
		Some(code) => Some(Ending {
			container: actor.id?,
			exit_code: code.parse().ok()?,
		}),
		None => None,
	};
	Some(Change { bot, ending })
}
