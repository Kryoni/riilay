#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
[[ "$(uname -s)" == Darwin ]] || { printf 'Run this check in the Mac VM.\n' >&2; exit 1; }
CHECK_DIR="$(mktemp -d "${TMPDIR:-/tmp/}relay-paging.XXXXXX")"
cleanup() { [[ "$CHECK_DIR" == "${TMPDIR:-/tmp/}"relay-paging.* ]] && rm -rf -- "$CHECK_DIR"; }
trap cleanup EXIT
printf 'Checking pagination, storage policy and durable sharing...\n'
xcrun --sdk macosx swiftc -swift-version 5 -O Relay/Models.swift Relay/MessageHistory.swift Relay/StorageRules.swift Relay/SharedInbox.swift Relay/PasteContent.swift Tests/main.swift -o "$CHECK_DIR/check-pagination"
"$CHECK_DIR/check-pagination"
