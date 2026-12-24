use std::{
	fs,
	io::{BufRead, BufReader, Write},
	net::TcpListener,
	path::{Path, PathBuf},
	sync::{Arc, Mutex},
	thread,
};

use aws_lc_rs::{
	digest::{SHA256, digest},
	signature::{Ed25519KeyPair, KeyPair},
};
use base64::{Engine, prelude::BASE64_STANDARD};
use fragment_daemon::{
	artifact::Artifacts,
	config::Config,
	protocol::{HelloResultPublicKeysItem, InstanceSpec},
};
use serde_json::json;

const GOOD: &str = "export default 'good'";
const CHANGED: &str = "export default 'changed'";

/// Answers every request with the current content.
fn serve(content: Arc<Mutex<&'static str>>) -> String {
	let listener = TcpListener::bind("127.0.0.1:0").unwrap();
	let address = format!("http://{}", listener.local_addr().unwrap());
	thread::spawn(move || {
		for stream in listener.incoming() {
			let mut stream = stream.unwrap();
			let request = BufReader::new(&stream).lines();
			request
				.map_while(Result::ok)
				.take_while(|line| !line.is_empty())
				.for_each(drop);
			let body = *content.lock().unwrap();
			write!(
				stream,
				"HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
				body.len()
			)
			.unwrap();
		}
	});
	address
}

/// A spec whose plugin is `GOOD` 1.0.0, with the signature of `signer` over `signed_version`.
fn spec(url: &str, generation: u64, signer: &Ed25519KeyPair, signed_version: &str) -> InstanceSpec {
	let sha256: String = digest(&SHA256, GOOD.as_bytes())
		.as_ref()
		.iter()
		.map(|byte| format!("{byte:02x}"))
		.collect();
	let signature = signer.sign(format!("base\n{signed_version}\n{sha256}").as_bytes());
	serde_json::from_value(json!({
		"botId": 1,
		"generation": generation,
		"state": "running",
		"image": format!("fragment-bot@sha256:{sha256}"),
		"memoryMb": 512,
		"cpu": 1.0,
		"credential": "1.1.hmac",
		"plugins": [{
			"key": "base",
			"version": "1.0.0",
			"sha256": sha256,
			"signature": BASE64_STANDARD.encode(signature),
			"url": url,
		}],
	}))
	.unwrap()
}

/// An empty data folder, one for each test.
fn folder(name: &str) -> PathBuf {
	let folder = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
	let _ = fs::remove_dir_all(&folder);
	folder
}

fn artifacts(folder: &Path, url: &str) -> Artifacts {
	let config = Config {
		api: url.into(),
		token: "token".into(),
	};
	Artifacts::new(folder, &config).unwrap()
}

fn public_key(signer: &Ed25519KeyPair) -> HelloResultPublicKeysItem {
	let public_key = BASE64_STANDARD.encode(signer.public_key());
	HelloResultPublicKeysItem::try_from(public_key).unwrap()
}

#[tokio::test]
async fn refuses_changed_files() {
	let folder = folder("artifact");
	let content = Arc::new(Mutex::new(CHANGED));
	let url = serve(content.clone());
	let artifacts = artifacts(&folder, &url);
	let signer = Ed25519KeyPair::generate().unwrap();
	let stranger = Ed25519KeyPair::generate().unwrap();
	let keys = [public_key(&signer)];
	let refused = async |spec: InstanceSpec, reason: &str| {
		let error = artifacts.install(&spec, &keys).await.unwrap_err();
		assert!(format!("{error:#}").contains(reason), "{error:#}");
		let generation = folder.join(format!("plugins/1/{}", spec.generation));
		assert!(!generation.exists());
	};

	refused(spec(&url, 1, &signer, "1.0.0"), "sha256").await;

	*content.lock().unwrap() = GOOD;
	let installed = artifacts
		.install(&spec(&url, 2, &signer, "1.0.0"), &keys)
		.await
		.unwrap();
	assert_eq!(fs::read_to_string(installed.join("base.js")).unwrap(), GOOD);
	refused(spec(&url, 3, &stranger, "1.0.0"), "assinatura").await;
	refused(spec(&url, 4, &signer, "2.0.0"), "assinatura").await;

	*content.lock().unwrap() = CHANGED;
	for file in fs::read_dir(folder.join("cache")).unwrap() {
		fs::write(file.unwrap().path(), CHANGED).unwrap();
	}
	refused(spec(&url, 5, &signer, "1.0.0"), "sha256").await;
}

#[tokio::test]
async fn keeps_used_generations() {
	let folder = folder("generations");
	let url = serve(Arc::new(Mutex::new(GOOD)));
	let artifacts = artifacts(&folder, &url);
	let signer = Ed25519KeyPair::generate().unwrap();
	let keys = [public_key(&signer)];
	let mut specs = Vec::new();
	for generation in 1..=3 {
		let spec = spec(&url, generation, &signer, "1.0.0");
		artifacts.install(&spec, &keys).await.unwrap();
		specs.push(spec);
	}
	let [old, fallback, running] = specs.try_into().unwrap();

	artifacts
		.prune_plugins(running.bot_id, &[running.generation, fallback.generation])
		.unwrap();

	let plugin =
		|spec: &InstanceSpec| folder.join(format!("plugins/1/{}/base.js", spec.generation));
	assert_eq!(fs::read_to_string(plugin(&running)).unwrap(), GOOD);
	assert_eq!(fs::read_to_string(plugin(&fallback)).unwrap(), GOOD);
	assert!(!plugin(&old).exists());
}
