use fragment_daemon::protocol::{ApiToDaemon, DaemonToApi, HelloResult, Manifest};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Value, json};

const API: &str = include_str!("../../../packages/protocol/fixtures/daemon/api.json");
const DAEMON: &str = include_str!("../../../packages/protocol/fixtures/daemon/daemon.json");

fn round_trip<T: Serialize + DeserializeOwned>(source: &str) -> Vec<T> {
	let values: Vec<Value> = serde_json::from_str(source).unwrap();
	values
		.into_iter()
		.map(|value| {
			let message: T = serde_json::from_value(value.clone())
				.unwrap_or_else(|error| panic!("{error}: {value}"));
			assert_eq!(serde_json::to_value(&message).unwrap(), value);
			message
		})
		.collect()
}

#[test]
fn reads_shared_fixtures() {
	let api = round_trip::<ApiToDaemon>(API);
	assert!(matches!(
		api[..],
		[
			ApiToDaemon::Apply(_),
			ApiToDaemon::Remove(_),
			ApiToDaemon::ReadyEvent(_),
			ApiToDaemon::Success(_),
			ApiToDaemon::Failure(_),
			ApiToDaemon::Inspect(_)
		]
	));
	let ApiToDaemon::Success(hello) = &api[3] else {
		unreachable!()
	};
	serde_json::from_value::<HelloResult>(hello.result.clone()).unwrap();
	let daemon = round_trip::<DaemonToApi>(DAEMON);
	assert!(matches!(
		daemon[..],
		[
			DaemonToApi::Hello(_),
			DaemonToApi::StatusEvent(_),
			DaemonToApi::StatusEvent(_),
			DaemonToApi::StatsEvent(_),
			DaemonToApi::LogEvent(_),
			DaemonToApi::Success(_),
			DaemonToApi::Success(_)
		]
	));
	let DaemonToApi::Success(inspected) = &daemon[6] else {
		unreachable!()
	};
	let manifest = serde_json::from_value::<Manifest>(inspected.result.clone()).unwrap();
	assert_eq!(serde_json::to_value(manifest).unwrap(), inspected.result);
}

#[test]
fn refuses_unknown_fields() {
	let mut values: Vec<Value> = serde_json::from_str(API).unwrap();
	values[0]["params"]["envs"] = json!([]);
	assert!(serde_json::from_value::<ApiToDaemon>(values[0].take()).is_err());
}
