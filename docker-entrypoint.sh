#!/bin/sh
set -eu

data_dir="${DATA_DIR:-/app/data}"
mkdir -p "$data_dir"

if [ "$(id -u)" = "0" ]; then
  if ! gosu renewal sh -c 'test -r "$1" && test -w "$1"' -- "$data_dir"; then
    echo "DATA_DIR is not writable by the renewal service user; fix the host directory owner/group or permissions before starting." >&2
    exit 1
  fi
  exec gosu renewal "$@"
fi

if ! test -r "$data_dir" || ! test -w "$data_dir"; then
  echo "DATA_DIR is not writable by the current container user ($(id -u):$(id -g)); fix the host directory owner/group or permissions before starting." >&2
  exit 1
fi
exec "$@"
