use std::fmt::Write;

use aws_lc_rs::{
	digest::{SHA256, digest},
	signature::{ED25519, UnparsedPublicKey},
};
use base64::{Engine, prelude::BASE64_STANDARD};

use crate::protocol::{HelloResultPublicKeysItem, PluginArtifact};

/// Lowercase hexadecimal, as in the messages.
pub fn sha256(content: &[u8]) -> String {
	let mut text = String::new();
	for byte in digest(&SHA256, content).as_ref() {
		let _ = write!(text, "{byte:02x}");
	}
	text
}

/// The signed text is described in packages/protocol/src/daemon.ts.
pub fn is_valid(plugin: &PluginArtifact, public_keys: &[HelloResultPublicKeysItem]) -> bool {
	let signed = format!("{}\n{}\n{}", *plugin.key, *plugin.version, *plugin.sha256);
	let Ok(signature) = BASE64_STANDARD.decode(&*plugin.signature) else {
		return false;
	};
	public_keys.iter().any(|key| {
		BASE64_STANDARD.decode(&**key).is_ok_and(|key| {
			UnparsedPublicKey::new(&ED25519, key)
				.verify(signed.as_bytes(), &signature)
				.is_ok()
		})
	})
}
