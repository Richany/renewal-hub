#!/bin/sh
set -eu

mkdir -p "${DATA_DIR:-/app/data}"
data_dir="${DATA_DIR:-/app/data}"
if ! gosu renewal sh -c 'test -r "$1" && test -w "$1"' -- "$data_dir"; then
  echo "DATA_DIR is not writable by the renewal service user; fix the host directory owner/group or permissions before starting." >&2
  exit 1
fi
exec gosu renewal "$@"
