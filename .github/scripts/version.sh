#!/usr/bin/env bash
# Refuses a tag that differs from the version of an app. Usage: version.sh <tag>
set -euo pipefail

tag=$1
code=0

check() {
	[ "$tag" = "v$2" ] && return
	echo "A tag $tag não corresponde a $1, que está na versão $2." >&2
	code=1
}

for app in api bot dashboard; do
	check "apps/$app/package.json" "$(jq -r .version "apps/$app/package.json")"
done
check apps/daemon/Cargo.toml "$(sed -n 's/^version = "\(.*\)"$/\1/p' apps/daemon/Cargo.toml)"
exit $code
