#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
trap 'printf "\nSetup stopped at line %s. Copy the final error here so we can fix it.\n" "$LINENO" >&2' ERR

if [[ "$(uname -s)" != Darwin ]]; then
  printf 'Run this script inside the macOS VM.\n' >&2
  exit 1
fi
printf '\nChecking Xcode…\n'
xcodebuild -version
DEVELOPER_DIR="$(xcode-select -p)"
export DEVELOPER_DIR
if [[ "$DEVELOPER_DIR" != *.app/Contents/Developer ]]; then
  printf 'Choose your installed Xcode under Xcode → Settings → Locations → Command Line Tools, then rerun.\n' >&2
  exit 1
fi
if ! xcodebuild -checkFirstLaunchStatus; then
  printf 'Open Xcode once and finish its component/license setup, then rerun this script.\n' >&2
  exit 1
fi

# A precompiled official Node runtime avoids compiling Node inside an Intel VM.
RELAY_TOOL_ROOT="$HOME/Library/Application Support/RelayBuildTools"
RELAY_NODE_VERSION='24.21.0'
case "$(uname -m)" in
  x86_64) RELAY_NODE_ARCH='x64' ;;
  arm64) RELAY_NODE_ARCH='arm64' ;;
  *) printf 'Unsupported Mac CPU.\n' >&2; exit 1 ;;
esac
RELAY_NODE_NAME="node-v${RELAY_NODE_VERSION}-darwin-${RELAY_NODE_ARCH}"
RELAY_NODE_FOLDER="$RELAY_TOOL_ROOT/$RELAY_NODE_NAME"
mkdir -p "$RELAY_TOOL_ROOT"
if [[ ! -x "$RELAY_NODE_FOLDER/bin/node" ]]; then
  printf '\nInstalling official Node.js %s in your user tools folder…\n' "$RELAY_NODE_VERSION"
  RELAY_NODE_ARCHIVE="$RELAY_NODE_NAME.tar.gz"
  curl --fail --location --retry 3 "https://nodejs.org/dist/v${RELAY_NODE_VERSION}/$RELAY_NODE_ARCHIVE" -o "$RELAY_TOOL_ROOT/$RELAY_NODE_ARCHIVE"
  curl --fail --location --retry 3 "https://nodejs.org/dist/v${RELAY_NODE_VERSION}/SHASUMS256.txt" -o "$RELAY_TOOL_ROOT/node-checksums.txt"
  (
    cd "$RELAY_TOOL_ROOT"
    awk -v archive="$RELAY_NODE_ARCHIVE" '$2 == archive {print}' node-checksums.txt > node-selected-checksum.txt
    [[ -s node-selected-checksum.txt ]]
    shasum -a 256 -c node-selected-checksum.txt
    tar -xzf "$RELAY_NODE_ARCHIVE"
  )
fi
export PATH="$RELAY_NODE_FOLDER/bin:$PATH"
export RELAY_NODE_BINARY="$RELAY_NODE_FOLDER/bin/node"
node --version

export PATH="$HOME/.relay-build-tools/ruby-3.3.12/bin:$PATH"
if ! command -v pod >/dev/null 2>&1; then
  source scripts/setup-ruby.sh
fi
pod --version
export PATH="$RELAY_NODE_FOLDER/bin:$PATH"

printf '\nInstalling locked Relay dependencies…\n'
npm ci
npm run check
printf '\nGenerating Relay’s iOS project…\n'
npm run ios:prepare
printf '\nInstalling native iOS libraries…\n'
(cd ios && pod install)
printf '\nOpening Relay in Xcode. Select your Personal Team under Signing & Capabilities.\n'
printf 'Connect your iPhone to VMware, select it in Xcode, and press Run. The Run scheme uses Release.\n'
printf 'This first build stores messages on the phone. Google Drive integration is the next step.\n'
open ios/Relay.xcworkspace
