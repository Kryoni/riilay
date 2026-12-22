#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
[[ "$(uname -s)" == Darwin ]] || { printf 'Run inside the Mac VM.\n' >&2; exit 1; }
TEAM="${DEVELOPMENT_TEAM:-${1:-}}"
if [[ ! "$TEAM" =~ ^[A-Z0-9]{10}$ ]]; then
  printf 'First add your Apple account in Xcode â†’ Settings â†’ Accounts.\n'
  printf 'Select the same Personal Team for BOTH Relay and RiilayShare targets.\n'
  printf 'Then run: DEVELOPMENT_TEAM=YOURTEAMID bash "Export Signed IPA.command"\n' >&2
  exit 1
fi
if [[ "${DEVELOPER_DIR:-$(xcode-select -p)}" != *.app/Contents/Developer ]] && [[ -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi
GROUP="${RIILAY_APP_GROUP:-group.dev.relay.transfer.shared}"
[[ "$GROUP" =~ ^group\.[A-Za-z0-9.-]+$ ]] || { printf 'Invalid App Group identifier.\n' >&2; exit 1; }
BUILD_DIR="$PWD/build-signed"
OUTPUT_DIR="$PWD/output"
mkdir -p "$OUTPUT_DIR"
bash "$PWD/Check Pagination.command" 2>&1 | tee "$OUTPUT_DIR/pagination.log"
bash "$PWD/Check Uploads.command" 2>&1 | tee "$OUTPUT_DIR/uploads-check.log"
printf 'Building and signing both targets with Xcode team %sâ€¦\n' "$TEAM"
xcodebuild -project Relay.xcodeproj -scheme Relay -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath "$BUILD_DIR" \
  -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" RIILAY_APP_GROUP="$GROUP" \
  CODE_SIGN_STYLE=Automatic CODE_SIGNING_ALLOWED=YES CODE_SIGNING_REQUIRED=YES \
  build 2>&1 | tee "$OUTPUT_DIR/build-signed.log"
APP="$BUILD_DIR/Build/Products/Release-iphoneos/Relay.app"
EXTENSION="$APP/PlugIns/RiilayShare.appex"
[[ -x "$APP/Relay" && -x "$EXTENSION/RiilayShare" ]] || { printf 'App or Share extension missing.\n' >&2; exit 1; }
# Use the same release filename as the unsigned exporter.
APP_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP/Info.plist")"
RELEASE_NUMBER="${APP_VERSION##*.}"
[[ "$RELEASE_NUMBER" =~ ^[0-9]+$ ]] || { printf 'Invalid release version: %s\n' "$APP_VERSION" >&2; exit 1; }
IPA_PATH="$OUTPUT_DIR/riilay Build v$RELEASE_NUMBER.ipa"
STAGE="$(mktemp -d "$OUTPUT_DIR/.signed-stage.XXXXXX")"
cleanup() { [[ "$STAGE" == "$OUTPUT_DIR"/.signed-stage.* ]] && rm -rf -- "$STAGE"; }
trap cleanup EXIT
for BUNDLE in "$EXTENSION" "$APP"; do
  [[ -f "$BUNDLE/embedded.mobileprovision" ]] || { printf 'Missing provisioning profile: %s\n' "$BUNDLE" >&2; exit 1; }
  /usr/bin/codesign --verify --strict "$BUNDLE"
  /usr/bin/security cms -D -i "$BUNDLE/embedded.mobileprovision" > "$STAGE/profile.plist"
  /usr/bin/codesign -d --entitlements :- "$BUNDLE" > "$STAGE/signed-entitlements.plist" 2>/dev/null
  PROFILE_GROUPS="$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:com.apple.security.application-groups' "$STAGE/profile.plist")"
  SIGNED_GROUPS="$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.application-groups' "$STAGE/signed-entitlements.plist")"
  [[ "$PROFILE_GROUPS" == *"$GROUP"* && "$SIGNED_GROUPS" == *"$GROUP"* ]] || { printf 'Both provisioning profiles must authorize App Group %s. Configure it in Xcode for both targets.\n' "$GROUP" >&2; exit 1; }
done
mkdir -p "$STAGE/Payload"
/usr/bin/ditto "$APP" "$STAGE/Payload/Relay.app"
(cd "$STAGE" && /usr/bin/zip -qry "$STAGE/Relay-signed.ipa" Payload)
/usr/bin/unzip -t "$STAGE/Relay-signed.ipa" > /dev/null
mv -f -- "$STAGE/Relay-signed.ipa" "$IPA_PATH"
printf '\nSigned IPA: %s\n' "$IPA_PATH"
printf 'Development profiles must include your iPhone. Re-signing with another tool can change entitlements.\n'
open -R "$IPA_PATH"
