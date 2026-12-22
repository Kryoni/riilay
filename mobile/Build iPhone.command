#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [[ "$(uname -s)" != Darwin ]]; then printf 'Run inside macOS.\n' >&2; exit 1; fi
if [[ ! -f ios/.xcode.env.local || ! -d ios/Relay.xcworkspace ]]; then
  printf 'Run Prepare Xcode.command first.\n' >&2
  exit 1
fi
source ios/.xcode.env.local
export PATH="$(dirname "$NODE_BINARY"):$HOME/.relay-build-tools/ruby-3.3.12/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
printf 'Using the signing team selected in Xcode. Choose your connected iPhone when prompted.\n'
npm run ios:device
