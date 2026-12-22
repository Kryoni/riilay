#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
[[ "$(uname -s)" == Darwin ]] || { printf 'Run this check in the Mac VM.\n' >&2; exit 1; }
CHECK_DIR="$(mktemp -d "${TMPDIR:-/tmp/}relay-uploads.XXXXXX")"
cleanup() { [[ "$CHECK_DIR" == "${TMPDIR:-/tmp/}"relay-uploads.* ]] && rm -rf -- "$CHECK_DIR"; }
trap cleanup EXIT
printf 'Checking offline upload protocol and retry safety...\n'
xcrun --sdk macosx swiftc -swift-version 5 -parse-as-library -O Relay/Models.swift Relay/MessageHistory.swift Relay/StorageRules.swift Relay/Drive.swift Tests/UploadAuthStub.swift Tests/UploadChecks.swift -o "$CHECK_DIR/check-uploads"
"$CHECK_DIR/check-uploads"
