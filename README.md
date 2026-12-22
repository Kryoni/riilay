<p align="center">
  <img src="riilay-banner.png" alt="riilay — Send anything. Find it everywhere." width="100%">
</p>

<p align="center"><strong>Your personal transfer stream across devices.</strong><br>Send text, photos and files through your own Google Drive.</p>

<p align="center">
  <img alt="Windows x64" src="https://img.shields.io/badge/Windows-x64-c15f3c">
  <img alt="macOS Intel" src="https://img.shields.io/badge/macOS-Intel-c15f3c">
  <img alt="iPhone" src="https://img.shields.io/badge/iOS-native-c15f3c">
  <img alt="Web" src="https://img.shields.io/badge/Web-PWA-c15f3c">
  <img alt="Desktop 0.1.22" src="https://img.shields.io/badge/desktop-0.1.22-141413">
</p>

<p align="center">
  <a href="#download">Download</a> · <a href="#features">Features</a> · <a href="#installation">Installation</a> · <a href="#google-drive-setup">Google Drive setup</a> · <a href="#release-history">Release history</a>
</p>

riilay keeps your personal transfers in one continuous conversation. Open the app on your computer, iPhone or browser and access files while the sending device is offline. It uses Google Drive as the storage backend, with a shared transfer format and separate platform-specific interfaces.

## Features

- **Cross-device transfers** — Send messages, photos and files with one shared Google Drive history.
- **Media and file tools** — Inline photo and supported video previews, Recent Files search, copy, share and download.
- **Offline queue** — Drafts and retryable uploads are saved locally, with resumable uploads and background sync while the app is running.
- **Your personal space** — Light/dark appearance, responsive layouts, storage monitoring and optional transfer cleanup.
- **Native iPhone integration** — UIKit/SwiftUI services, native media viewers, interactive keyboard, share extension and app-specific gesture controls.

## Download

| Platform | Version | File | Requirements |
|---|---|---|---|
| Windows | 0.1.22 | [riilay-0.1.22-Windows.exe](https://github.com/Kryoni/riilay-transfer/releases/download/desktop-v0.1.22/riilay-0.1.22-Windows.exe) | Windows x64 |
| macOS | 0.1.22 | [riilay-0.1.22-macOS-Intel.zip](https://github.com/Kryoni/riilay-transfer/releases/download/desktop-v0.1.22/riilay-0.1.22-macOS-Intel.zip) | Intel macOS 12+ |
| iPhone | 1.1.24 (build 29) | [riilay-iOS-v1.1.24-build29.ipa](https://github.com/Kryoni/riilay-transfer/releases/download/ios-v1.1.24/riilay-iOS-v1.1.24-build29.ipa) | Compatible iPhone; signing required |
| iPhone source | 1.1.25 (build 30) | [Relay-iOS-Xcode.zip](https://github.com/Kryoni/riilay-transfer/releases/download/ios-v1.1.25-source/Relay-iOS-Xcode.zip) | macOS with full Xcode |
| Web archive | 2026.10.13 | [Relay-Web.zip](https://github.com/Kryoni/riilay-transfer/releases/download/web-2026.10.13/Relay-Web.zip) | HTTPS hosting and a compatible OAuth client |

[View every archived release](https://github.com/Kryoni/riilay-transfer/releases) · [Download verification and SHA-256 checksums](RELEASE-VERIFICATION.md).

The desktop downloads are personal test builds. The iPhone IPA needs signing for a compatible device. The 1.1.25 release supplies Xcode source only. Two historical crashing iOS builds are marked as pre-releases and should be used only for investigation.

## Installation

### Windows

1. Download the portable EXE and save it in a permanent folder.
2. Launch it. The Electron runtime is unpacked automatically.
3. Import a Desktop OAuth client JSON in Settings and continue with Google, or use the local sandbox where available.

The executable is unsigned. An installed build from the source can start directly using `npm run package:dir` and `npm run install:windows`.

### Mac

1. Download the Intel ZIP and extract it on macOS.
2. Run the included Prepare command once to apply a local ad-hoc signature.
3. Move the app into Applications, launch it, and import your Desktop OAuth client.

The package is an Intel test build and is not notarized. See [macOS setup](docs/macos-desktop.md).

### iPhone

1. Download the IPA and use a signing workflow such as Xcode or Sideloadly.
2. Keep the bundle identifier `dev.relay.transfer` when updating an existing installation.
3. Open riilay and sign in with Google. The Share extension also requires matching App Group and Keychain provisioning.

To build the latest native source, extract the Xcode archive on a Mac with full Xcode installed and run its included Export Unsigned IPA command. Follow [the native project instructions](ios-native/README.md) for signing and build details.

### Web

The browser edition is a responsive installable web app. Build the current source with `npm run build:web` and deploy the output to HTTPS hosting with the supplied Worker configuration. Configure your own account and OAuth identifiers before deployment. The historical ZIP is provided for development reference.

## Google Drive setup

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable the Drive API.
2. Configure OAuth consent, test users if needed, and the identity and `drive.file` scopes.
3. Create a **Desktop app** OAuth client for Windows/Mac, download the JSON, and import it under Settings.
4. Configure the Web and iOS OAuth clients for their respective origins/redirects when building those platforms. For the native source packager, copy `mobile/config/GoogleOAuthClient.example.plist` to `mobile/config/GoogleOAuthClient.plist` and enter your own public client and reversed client identifiers.
5. Sign in on the devices that should share one transfer history.

The desktop token store uses platform secure storage. Native iOS uses Keychain. The Worker uses encrypted session cookies and server-side configuration. Your own Drive's storage allowance, account permissions and provider limits apply.

## Privacy

- Files and message records are stored in your own app-created riilay folder on Google Drive.
- Google identity and authorization are used for sign-in. Public-link previews may use a Cloudflare endpoint.
- Local attachment caches and queued drafts can persist on the device until removed. Deletion and storage cleanup follow the selected settings.
- Never publish OAuth secrets, session encryption keys, access tokens, account logs or personal transfer contents.

See the included browser [Privacy notice](web/public/privacy.html) and [Terms](web/public/terms.html). Verify your own provider settings before deployment.

## Project layout

[Download the reviewed current source archive](https://github.com/Kryoni/riilay-transfer/blob/main/riilay-source.zip).

| Path | Purpose |
|---|---|
| [`src/`](src/) + [`desktop/`](desktop/) | Electron/React desktop interface, native actions and Google Drive integration |
| [`web/`](web/) + [`worker/`](worker/) | Responsive browser client, OAuth session Worker and link previews |
| [`ios-native/`](ios-native/) + [`ios-ui/`](ios-ui/) | Native Xcode app, bundled interface and Share extension |
| [`mobile/`](mobile/) | Earlier Expo native development preview |
| [`docs/`](docs/) + [`tests/`](tests/) + [`tools/`](tools/) | Architecture references, tests and packaging helpers |

Development commands:

```powershell
npm ci
npm ci --prefix mobile
npm test
npm run build
npm run dev
```

Build Windows with `npm run package`, Intel Mac with `npm run package:mac`, and the web app with `npm run build:web`.

## Credits

riilay is developed by the project owner and uses Electron/Chromium, React, Vite, Lucide, SwiftUI/UIKit/AVKit, Google Drive and Cloudflare Workers. The supplied riilay mark and warm orange palette are used in the applications and banner. Comfortaa, Instrument Sans, Bricolage Grotesque and Google Sans are distributed with their existing font licenses.

See [third-party notices](THIRD-PARTY-NOTICES.md) and individual license texts in [`licensing/`](licensing/).

## Release history

Historical releases are listed by original local artifact date. Each desktop, iOS or web version uses its own release tag. Source snapshots and IPA builds have distinct labels.

| Version | Original date | Changes |
|---|---|---|
| [iOS 1.1.25 (build 30) — Xcode source](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.25-source) | 2026-10-27 | Source-only Xcode update with prioritized queued delivery, multipart fast path for files up to 5 MiB, resumable large uploads and upload regression checks. The source archive’s README was sanitized to remove a local network address; application source is identical. |
| [Desktop 0.1.22](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.22) | 2026-10-16 | Recent Files filename search, inline video/fullscreen playback, and cleaner image/document cards. Unsupported or larger videos continue to use download or Drive. |
| [iOS 1.1.24 (build 29)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.24) | 2026-10-15 | Stable history reading anchor, native foreground jump arrow and streamlined video hold menus. |
| [iOS 1.1.23 (build 28)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.23) | 2026-10-15 | Native-only full-screen AVKit controls, preserving inline playback position. |
| [iOS 1.1.22 (build 27)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.22) | 2026-10-15 | Inline video playback with fullscreen handoff, single-player lifecycle and authenticated cached originals. |
| [iOS 1.1.21 (build 26)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.21) | 2026-10-15 | Clean video and document cards, with video metadata accessible through the native hold menu. |
| [iOS 1.1.20 (build 25)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.20) | 2026-10-15 | Bitmap-native context previews and video poster thumbnails, native playback sheet and photo/video imports. |
| [iOS 1.1.19 (build 24)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.19) | 2026-10-15 | Single owned preview snapshot and stable history anchoring during refresh. |
| [iOS 1.1.18 (build 23)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.18) | 2026-10-15 | Notice placement respecting native glass and grouped image selection for context previews. |
| [iOS 1.1.17 (build 22)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.17) | 2026-10-15 | Jump arrow consumes touch completion, and sent/received messages use matching translucent glass cards. |
| [iOS 1.1.16 (build 21)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.16) | 2026-10-15 | Recent Files search, native zoomable image viewer, improved jump-arrow animation and plus menu presentation. |
| [iOS 1.1.15 (build 20)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.15) | 2026-10-15 | Drive app handoff and jump arrow anchored to the measured composer position. |
| [iOS 1.1.14 (build 19)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.14) | 2026-10-15 | Gradual status blur, image metadata moved to long-press details and reordered native attachment actions. |
| [iOS 1.1.13 (build 18)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.13) | 2026-10-15 | Full-window message coverage and native status-region blur with accessibility fallback. |
| [iOS 1.1.12 (build 17)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.12) | 2026-10-15 | Native clear glass bars with live Reduce Transparency fallback, content beneath both bars, and header layout adjustments. |
| [iOS 1.1.11 (build 16)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.11) | 2026-10-15 | SDK corner configuration call corrected after the build 15 compiler error. Preserves native glass and gesture history. |
| [iOS 1.1.9 (build 14)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.9) | 2026-10-15 | Native system font, translucent bars, compact composer and keyboard focus retention on Send. |
| [iOS 1.1.8 (build 13)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.8) | 2026-10-15 | Whole-message context preview, scrollbar clipping correction and media insertion from native text paste callbacks. |
| [iOS 1.1.7 (build 12)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.7) | 2026-10-15 | Startup correction using UIKit designated initialization and guarded context-menu registration; launch was confirmed in the original development chat. |
| [iOS 1.1.6 (build 11) — known crash retry](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.6-crash-r1) | 2026-10-15 | Interactive keyboard dismissal, native + menu, context/edit menus, shorter sharing sheets and paste-provider support. Archived as an identified startup-crash build. |
| [iOS 1.1.6 (build 11) — known crash](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.6-crash) | 2026-10-15 | Interactive keyboard dismissal, native + menu, context/edit menus, shorter sharing sheets and paste-provider support. Archived as an identified startup-crash build. |
| [iOS 1.1.5 (build 10)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.5) | 2026-10-15 | Native UIKit message/search editors, image layouts, native context/file actions and deletion confirmation. |
| [iOS 1.1.4 (build 9)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.4) | 2026-10-15 | Improved jump-to-latest animation, visibility and cancellation of kinetic scrolling. |
| [iOS 1.1.3 (build 8)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.3) | 2026-10-15 | Full-window background, lower composer placement and square scroll clipping. |
| [iOS 1.1.2 (build 7)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.2) | 2026-10-15 | Bundled website UI in a local WKWebView with native services, corrected SDK state delivery, gesture history paging and native preview/actions. |
| [iOS 1.1.1 (build 5)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.1) | 2026-10-15 | Website-matched sign-in and theme, animated jump navigation, native attachment menu, photo saving and improved Share extension readiness checks. |
| [iOS 1.1.0 (build 4)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.1.0) | 2026-10-14 | First archived riilay native IPA, with branded app and embedded iOS Share extension. |
| [Desktop 0.1.21](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.21) | 2026-10-14 | Chunked file staging and resumable uploads, removing earlier fixed transfer caps up to Drive’s documented file limit. Full-size 5 TB transfers were not tested. |
| [Desktop 0.1.20](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.20) | 2026-10-14 | Clears the composer after durable local queueing so new messages can be composed while uploads progress. |
| [Desktop 0.1.19](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.19) | 2026-10-14 | Keeps the composer focused after photo paste and adds per-attachment Delete with confirmation matching the storage policy. |
| [Desktop 0.1.18](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.18) | 2026-10-14 | Minute-based cleanup, configurable trash or permanent deletion, and staged attachments that wait for Send. |
| [Desktop 0.1.17](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.17) | 2026-10-14 | Optional storage automation: make room by removing oldest transfers and schedule deletion of old transfers. |
| [Desktop 0.1.9](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.9) | 2026-10-14 | Photo thumbnails in Recent Files and responsive conversation photo sizing. |
| [Desktop 0.1.8](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.8) | 2026-10-14 | Thin light/dark brand squiggle and automatic YouTube previews with title, channel and thumbnail. |
| [Desktop 0.1.7](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.7) | 2026-10-14 | Aligns sidebar branding and sign-in artwork, with spacing refinements in Settings. |
| [Desktop 0.1.6](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.6) | 2026-10-14 | Moves Recent Files into the left sidebar, adds a narrow-window Recent Files dialog and centers the sign-in wordmark. |
| [Desktop 0.1.5](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.5) | 2026-10-14 | Rebrand from Relay to riilay across apps, using supplied icons and wordmarks. Preserves existing account, profile and Drive folder identity. |
| [iOS 1.0.2 (build 3)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.0.2) | 2026-10-14 | Second archived Relay IPA and early riilay-branded Xcode source package. The native app’s version and build are confirmed from its Info.plist. |
| [iOS 1.0.0 (build 1)](https://github.com/Kryoni/riilay-transfer/releases/tag/ios-v1.0.0) | 2026-10-13 | Earliest archived native Relay IPA. Native transfer prototype and Comfortaa font; original feature-level notes for this binary are unavailable. |
| [Desktop 0.1.1](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.1) | 2026-10-13 | Early Relay desktop update alongside the browser companion. The exact per-build change list has not survived; the original portable Windows artifact is preserved. |
| [Web 2026.10.13](https://github.com/Kryoni/riilay-transfer/releases/tag/web-2026.10.13) | 2026-10-13 | Archived browser companion for the original Relay desktop release. Calendar version assigned from archive date because there is no separate semantic web version in the package. |
| [Desktop 0.1.0](https://github.com/Kryoni/riilay-transfer/releases/tag/desktop-v0.1.0) | 2026-10-12 | Initial Relay personal transfer stream with text, photos, files, local sandbox and Google Drive integration. The Intel macOS archive followed the Windows build. |

Development records mention desktop 0.1.2–0.1.4 and 0.1.10–0.1.16, plus iOS 1.1.10. No corresponding standalone artifacts were found in the inspected archive folders. The current source is available on the default branch, and earlier binary releases preserve their original binaries.

## License and distribution

This is a private project archive. The repository does not grant an open-source license for riilay itself. Third-party components remain governed by their respective licenses.
