#!/usr/bin/env bash
# Registers a bot image in the API, with the SDK version inside it. Usage: register.sh <image@digest>
set -euo pipefail

image=$1
: "${FRAGMENT_API_URL:?Defina o endereço da API.}" "${FRAGMENT_KEY:?Defina uma chave com o escopo runtime:publish.}"
sdk=$(jq -r .version packages/plugin-sdk/package.json)

# The key goes through a file descriptor, because the arguments of a process are visible to the others.
if ! answer=$(jq -n --arg image "$image" --arg sdk "$sdk" '{ $image, $sdk }' | curl --silent --show-error --max-time 30 \
	--header @<(echo "Authorization: Bearer $FRAGMENT_KEY") --header 'Content-Type: application/json' \
	--data @- --write-out '\n%{http_code}' "${FRAGMENT_API_URL%/}/publish/runtimes"); then
	echo 'A imagem não foi registrada: a API não respondeu. Confira FRAGMENT_API_URL e veja se a API está no ar.' >&2
	exit 1
fi

status=${answer##*$'\n'}
body=${answer%$'\n'*}
# A proxy or another site in the address answers with HTML, even with status 200.
if ! id=$(jq -er .id <<< "$body" 2> /dev/null); then
	reason=$(jq -er .message <<< "$body" 2> /dev/null) || reason='A resposta não tem o formato da API do Fragment. Confira FRAGMENT_API_URL.'
	echo "A imagem não foi registrada (HTTP $status). $reason" >&2
	exit 1
fi
echo "$image registrada com o SDK $sdk (versão $id do bot)."
