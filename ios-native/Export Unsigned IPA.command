#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [[ "$(uname -s)" != Darwin ]]; then printf 'Run inside the Mac VM.\n' >&2; exit 1; fi
if [[ "${DEVELOPER_DIR:-$(xcode-select -p)}" != *.app/Contents/Developer ]] && [[ -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi
if ! xcodebuild -checkFirstLaunchStatus; then
  printf 'Open Xcode and finish its initial license/components setup.\n' >&2; exit 1
fi
BUILD_DIR="$PWD/build"
APP_PATH="$BUILD_DIR/Build/Products/Release-iphoneos/Relay.app"
OUTPUT_DIR="$PWD/output"
mkdir -p "$OUTPUT_DIR"
trap 'printf "\nBuild stopped at line %s. Copy the final error from output/build.log.\n" "$LINENO" >&2' ERR
bash "$PWD/Check Pagination.command" 2>&1 | tee "$OUTPUT_DIR/pagination.log"
bash "$PWD/Check Uploads.command" 2>&1 | tee "$OUTPUT_DIR/uploads-check.log"
printf '\nBuilding riilay and its Share extension for a physical iPhone (Release, unsigned)...\n'
xcodebuild -project Relay.xcodeproj -scheme Relay -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath "$BUILD_DIR" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY='' \
  build 2>&1 | tee "$OUTPUT_DIR/build.log"
if [[ ! -d "$APP_PATH" || ! -x "$APP_PATH/Relay" ]]; then
  printf 'The iPhone app bundle was not produced. Read output/build.log.\n' >&2; exit 1
fi
# The final version component is the user's release number: 1.1.21 -> Build v21.
# Rebuilding the same release keeps its name; a new release advances the number.
APP_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP_PATH/Info.plist")"
RELEASE_NUMBER="${APP_VERSION##*.}"
[[ "$RELEASE_NUMBER" =~ ^[0-9]+$ ]] || { printf 'Invalid release version: %s\n' "$APP_VERSION" >&2; exit 1; }
IPA_PATH="$OUTPUT_DIR/riilay Build v$RELEASE_NUMBER.ipa"
if [[ ! -f "$APP_PATH/WebUI/index.html" || ! -d "$APP_PATH/WebUI/assets" ]]; then
  printf 'The bundled website UI is missing. Download the complete latest source ZIP and rebuild.\n' >&2; exit 1
fi
EXTENSION_PATH="$APP_PATH/PlugIns/RiilayShare.appex"
if [[ ! -x "$EXTENSION_PATH/RiilayShare" ]]; then
  printf 'Share extension missing. The IPA will not be packaged without it.\n' >&2; exit 1
fi
if ! /usr/bin/lipo -info "$APP_PATH/Relay" | /usr/bin/grep -q arm64; then
  printf 'The app is missing the physical-iPhone arm64 architecture.\n' >&2; exit 1
fi
STAGING_DIR="$(mktemp -d "$OUTPUT_DIR/.ipa-stage.XXXXXX")"
cleanup() { [[ "$STAGING_DIR" == "$OUTPUT_DIR"/.ipa-stage.* ]] && rm -rf -- "$STAGING_DIR"; }
trap cleanup EXIT
mkdir -p "$STAGING_DIR/Payload"
/usr/bin/ditto "$APP_PATH" "$STAGING_DIR/Payload/Relay.app"
# Preserve the requested App Group entitlement for the eventual signing tool.
# Ad-hoc signatures alone cannot install an app on a physical iPhone.
GROUP_ID="$(/usr/libexec/PlistBuddy -c 'Print :RiilayAppGroup' "$APP_PATH/Info.plist")"
cp "$PWD/Relay/Relay.entitlements" "$STAGING_DIR/requested-entitlements.plist"
/usr/libexec/PlistBuddy -c "Set :com.apple.security.application-groups:0 $GROUP_ID" "$STAGING_DIR/requested-entitlements.plist"
for BUNDLE in "$STAGING_DIR/Payload/Relay.app/PlugIns/RiilayShare.appex" "$STAGING_DIR/Payload/Relay.app"; do
  /usr/bin/codesign --force --sign - --entitlements "$STAGING_DIR/requested-entitlements.plist" "$BUNDLE"
  /usr/bin/codesign --verify --strict "$BUNDLE"
done
(
  cd "$STAGING_DIR"
  /usr/bin/zip -qry "$STAGING_DIR/Relay-unsigned.ipa" Payload
)
/usr/bin/unzip -t "$STAGING_DIR/Relay-unsigned.ipa" > /dev/null
mv -f -- "$STAGING_DIR/Relay-unsigned.ipa" "$IPA_PATH"
printf '\nIPA created:\n%s\n' "$IPA_PATH"
printf 'Copy this IPA to Windows and sign/install it using Sideloadly.\n'
printf 'Keep bundle ID dev.relay.transfer and the Share extension. Both targets require the same App Group.\n'
printf 'If Sideloadly cannot provision that group, use Export Signed IPA.command with your Xcode Personal Team instead.\n'
open -R "$IPA_PATH"
