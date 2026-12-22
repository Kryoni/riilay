#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"

if [[ "$(uname -s)" != Darwin ]]; then
  printf 'Run this script inside macOS.\n' >&2
  exit 1
fi
if [[ ! -f ios/.xcode.env.local || ! -d ios/Relay.xcworkspace ]]; then
  printf 'Run Prepare Xcode.command first.\n' >&2
  exit 1
fi

source ios/.xcode.env.local
export PATH="$(dirname "$NODE_BINARY"):$HOME/.relay-build-tools/ruby-3.3.12/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

APP_NAME='Relay'
BUILD_DIR="$PWD/build-unsigned"
APP_PATH="$BUILD_DIR/Build/Products/Release-iphoneos/$APP_NAME.app"
IPA_DIR="$PWD/unsigned-ipa"
IPA_PATH="$IPA_DIR/$APP_NAME-unsigned.ipa"

printf 'Building %s for a physical iPhone without a signing identity…\n' "$APP_NAME"
xcodebuild \
  -workspace ios/Relay.xcworkspace \
  -scheme "$APP_NAME" \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath "$BUILD_DIR" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY='' \
  build

if [[ ! -d "$APP_PATH" ]]; then
  printf 'Build completed but the app bundle was not found: %s\n' "$APP_PATH" >&2
  exit 1
fi

rm -rf "$IPA_DIR/Payload"
mkdir -p "$IPA_DIR/Payload"
ditto "$APP_PATH" "$IPA_DIR/Payload/$APP_NAME.app"
rm -f "$IPA_PATH"
(cd "$IPA_DIR" && /usr/bin/zip -qry "$IPA_PATH" Payload)
/usr/bin/unzip -t "$IPA_PATH" >/dev/null

printf '\nUnsigned IPA ready:\n%s\n' "$IPA_PATH"
printf 'Copy this file to Windows, then use Sideloadly to sign and install it over USB.\n'
