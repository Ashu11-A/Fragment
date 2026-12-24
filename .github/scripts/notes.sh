#!/usr/bin/env bash
# Prints the notes of a release in Markdown. Usage: notes.sh <tag> <image@digest>
set -euo pipefail

tag=$1
image=$2
previous=$(git describe --tags --abbrev=0 --match 'v*' "$tag^")

echo "## Mudanças desde $previous"
echo
git log --no-merges --format='- %s (%h)' "$previous..$tag"
echo
echo '## Imagem do bot'
echo
echo '```'
echo "$image"
echo '```'
