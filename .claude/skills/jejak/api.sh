#!/bin/sh
set -eu

usage() {
  echo "Usage: api.sh METHOD /path [name=value ...]    (query, for GET)" >&2
  echo "       api.sh METHOD /path - < body.json       (JSON body)" >&2
  exit 64
}

[ $# -ge 2 ] || usage
method=$1
path=$2
shift 2

case "$path" in
  /*) ;;
  *) usage ;;
esac

config="$HOME/.config/jejak"
address=http://localhost:3100

if [ -s "$config/url" ]; then
  address=$(tr -d '[:space:]' < "$config/url")
  address=${address%/}
fi

case "$address" in
  *@*) allowed=no ;;
  https://* | http://localhost | http://localhost:* | http://127.0.0.1 | http://127.0.0.1:*) allowed=yes ;;
  *) allowed=no ;;
esac

if [ "$allowed" = no ]; then
  echo "The address in $config/url must start with https://, or be http://localhost." >&2
  exit 65
fi

if [ ! -s "$config/token" ]; then
  echo "No token in $config/token." >&2
  exit 66
fi

token=$(tr -d '[:space:]' < "$config/token")

case "$token" in
  *[!A-Za-z0-9_-]*)
    echo "$config/token doesn't hold a Jejak token." >&2
    exit 66
    ;;
esac

if [ "${1:-}" = - ]; then
  set -- --header "Content-Type: application/json" --data-binary @-
else
  for pair in "$@"; do
    shift
    case "$pair" in
      [a-zA-Z]*=*) set -- "$@" --data-urlencode "$pair" ;;
      *) usage ;;
    esac
  done
  [ $# -eq 0 ] || set -- --get "$@"
fi

# -q comes first so ~/.curlrc can't add a proxy or a log that sees the token. --noproxy does the
# same for http_proxy and ALL_PROXY, which would receive a plain http request readable.
curl -q --noproxy localhost,127.0.0.1 --silent --show-error --globoff --max-time 30 --request "$method" \
  --write-out '\nHTTP %{http_code}\n' --config /dev/fd/3 "$@" "$address/api$path" 3<<EOF
header = "Authorization: Bearer $token"
EOF
