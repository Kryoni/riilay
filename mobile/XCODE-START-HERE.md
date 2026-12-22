# Build Relay on your iPhone

This is Relay's existing Expo SDK 57 / React Native code, compiled as a native
iPhone app with Xcode. It is not a new empty SwiftUI project. This first build
has the native keyboard, chat, photo/file picking, saving/sharing and local
message persistence. **Google login/Drive sync are not implemented yet.**

## Prepare

Extract the project ZIP in the Mac VM. Keep the folder intact. In Terminal run:

```bash
bash "$HOME/Downloads/Relay-iOS/Prepare Xcode.command"
```

The script installs checksum-verified official Node 24.21.0 under your own
Library/Application Support/RelayBuildTools folder. It installs private
Ruby 3.3.12 and CocoaPods 1.17.0 if needed,
runs npm ci, lint and typecheck, generates ios/ using Expo, installs Pods and
opens **ios/Relay.xcworkspace**. Installing tools/libraries can take a while,
particularly while compiling Ruby for the first time. The Ruby build uses the
pinned ruby-build v20261013 source included in vendor/, verifies the source
checksums for Ruby/OpenSSL/YAML, and installs only into ~/.relay-build-tools.
Homebrew is not used: its current installer rejects this Intel VM. No sudo or
changes to system Ruby are needed. Progress stays visible in Terminal. Rerunning
preparation uses `--no-clean` so the signing setup isn't deliberately erased.

Xcode 26.6/macOS 26.7.1 meet SDK 57's minimum requirement. Xcode 26.6 ships the
iOS 26.5 SDK, and Apple's table lists device support as iOS 15 or later. The
iPhone is on iOS 27: start by checking its device destination in Xcode. If
Xcode explicitly reports that its device OS is unsupported, install stable
Xcode 27 from Apple's developer downloads. Do not confuse the simulator SDK
version with the connected phone's iOS version. Avoid the VM simulator when
possible; build directly for the physical iPhone.

## Sign and run

1. Cancel any New Project wizard. Open the generated Relay.xcworkspace.
2. Xcode → Settings → Accounts: add your Apple Account yourself. A paid
   membership isn't required for a Personal Team device test.
3. Select the Relay project, Relay target → Signing & Capabilities. Enable
   Automatically manage signing and choose your **Personal Team**. The bundle
   ID is dev.relay.transfer. If Apple reports it unavailable, we must choose a
   unique ID in app.json and use that same ID for the later Google iOS client.
4. Plug in your iPhone. VMware → VM → Removable Devices → Apple iPhone →
   Connect (Disconnect from host). Unlock the phone and accept Trust.
5. Select the iPhone in Xcode's destination menu. Complete any pairing or
   Developer Mode prompts on the phone. Select the Relay scheme and press Run.
6. The generated shared Run scheme uses **Release**, embedding JavaScript so
   Relay runs without Expo Go, Metro or the laptop once installed. The config
   plugin pins Node's absolute Mac path for GUI Xcode builds. It does not
   include an Apple account, signing certificate, token or provisioning profile.

After signing is configured, Build iPhone.command invokes the release device
build for later rebuilds. With free provisioning, rebuild/reinstall before the
seven-day profile expires. Do not delete the installed app just to refresh it;
deleting the app removes its private local messages and attachments.

## Verification still needed

Source lint, TypeScript and JavaScript bundling can run on Windows. Pods, the
native Xcode compilation, Personal Team signing and installation must run on
your Mac/phone. After installing, test the keyboard, send a local note, attach
a photo, share/save it, scroll and jump down, close/reopen and check persistence.
No claim of a successful native build is made until Xcode completes it.

Sources: [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/),
[local builds](https://docs.expo.dev/guides/local-app-development/),
[Apple Xcode requirements](https://developer.apple.com/xcode/system-requirements),
[Apple Personal Team limits](https://developer.apple.com/help/account/basics/about-your-developer-account),
[CocoaPods setup](https://guides.cocoapods.org/using/getting-started.html),
[Ruby installation](https://www.ruby-lang.org/en/documentation/installation/) and
[ruby-build](https://github.com/rbenv/ruby-build).

## Windows USB install alternative

If Apple Account sign-in or USB passthrough inside the macOS VM fails, build an
unsigned device IPA in the VM and sign/install it from Windows with Sideloadly.
Follow [INSTALL-ON-IPHONE-FROM-WINDOWS.md](./INSTALL-ON-IPHONE-FROM-WINDOWS.md).
This still uses an Apple Account for Sideloadly signing, but it does not require
signing macOS into iCloud. It does not grant Relay iCloud entitlements.
