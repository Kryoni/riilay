#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [[ "$(uname -s)" != Darwin ]]; then printf 'Run this command inside the Mac VM.\n' >&2; exit 1; fi
if [[ "${DEVELOPER_DIR:-$(xcode-select -p)}" != *.app/Contents/Developer ]] && [[ -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi
printf '\nChecking Xcode and the physical-iPhone SDK...\n'
xcodebuild -version
xcrun --sdk iphoneos --show-sdk-version
if ! xcodebuild -checkFirstLaunchStatus; then
  printf '\nOpen Xcode once and finish its license/components setup, then rerun.\n' >&2
  exit 1
fi
printf '\nChecking the Relay project...\n'
xcodebuild -list -project Relay.xcodeproj
printf '\nOpening Relay in Xcode. No Node, Homebrew, CocoaPods or Apple sign-in is required for the unsigned build.\n'
open Relay.xcodeproj
printf '\nTo build and create the IPA, run:\n'
printf 'bash "%s/Export Unsigned IPA.command"\n' "$PWD"
