# Relay on macOS

The standalone Electron desktop client supports Intel macOS 12 or later. This
build targets the Intel macOS VM. It uses native Mac window controls and menus,
Command-C/V, file pickers, downloads, clipboard, and encrypted local storage.
The renderer shares the Windows app UI; this is not a SwiftUI or iPhone build.

Run `npm run package:mac` with Node dependencies and Python 3 installed. On
Windows, the packager writes directly into a ZIP to preserve Mac framework
symlinks and executable bits. Electron's official runtime download is checksum
verified. Only the built UI, desktop source and app icons go into `app.asar`;
no user accounts, OAuth JSON, saved messages, VM disks or environment files.

Extract `release/Relay-0.1.0-macOS-Intel.zip` **inside macOS**. Run the included
`Prepare Relay.command` once, or invoke it with `bash` in Terminal. It locally
ad-hoc signs the app and verifies that signature before launching. It neither
changes system security settings nor asks for a paid Apple membership. Move
`Relay.app` to Applications afterward. The Mac app has no seven-day expiry.
It is a personal test build, not Developer ID signed or notarized.

Import the existing **Desktop app** OAuth JSON in Relay Settings. Sign in to
the same Google account used by Windows/iPhone. The website uses a different
Web OAuth client; do not import its configuration. Existing transfer files stay
in the same Drive folder. The download action opens a native save dialog.

For protocol-v1 compatibility, Mac senders keep the legacy `windows` desktop
platform and add optional `os: macos` metadata. Old clients still accept the
records, though they may label them Windows beside the name My Mac. New desktop
builds preserve this metadata and display MAC. No deployed web schema change
is necessary for transferring files.

Windows unit/build and desktop integration checks plus archive integrity checks
can run on the build host. Native Mac launch, local signing, Keychain access and
Google login must still be checked on the VM. Local signatures can cause a
Keychain access prompt after rebuilding, unlike a consistent Developer ID
signature. See Electron's [packaging](https://www.electronjs.org/docs/latest/tutorial/application-distribution)
and [signing](https://www.electronjs.org/docs/latest/tutorial/code-signing) docs.
