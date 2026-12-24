#!/usr/bin/env bash
# Builds the daemon on a machine of the same architecture, into dist/. Usage: daemon.sh <x64|arm64>
set -euo pipefail

name=fragment-daemon-linux-$1

# From its folder, where cargo finds rust-toolchain.toml.
(cd apps/daemon && cargo build --release --locked)
install -D apps/daemon/target/release/fragment-daemon "dist/$name"
cd dist
sha256sum "$name" > "$name.sha256"
