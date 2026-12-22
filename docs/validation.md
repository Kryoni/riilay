# Validation — October 11, 2026

`npm test`: 33 passing tests covering desktop credential validation, PKCE,
callback state checking, cancellation, token refresh, consent denial, transfer
validation, pagination, retry/backoff, resumable upload offset recovery,
commit-after-upload, reserved-ID reuse, restart persistence, account isolation,
and upload/sync concurrency. Six new browser Drive tests cover trusted-host
authorization, pagination, uncertain chunk recovery, persisted resumable URLs,
forbidden browser-header avoidance, manifest compatibility, malformed/oversized
records, and expired-session behavior.

Eight additional checks cover active/idle/minimized polling, hidden-page pause
and immediate resume, non-overlapping refreshes, activity without timer
starvation, shutdown, and creation/rename of the shared `Relay` folder in both
Drive clients. The folder migration preserves its ID and contents.

`npm run build`: TypeScript checks and Vite production build passed.

`npm run test:desktop`: all nine integration checks passed, with zero renderer
errors. This exercised the actual Electron window and isolated preload, keyboard
sending, multiline rendering, native-dialog attachment flow, image preview,
right-click text/image copying, byte-identical downloads, search,
OAuth configuration import, a mocked system-browser launch, cancellation,
restart persistence, and sandbox/context-isolation settings.

The suite used separate test profiles, synthetic files, mocked native dialogs,
and an intercepted browser-open call. The real OAuth provider and Google Drive
were not contacted. Live sign-in, live Drive uploads/downloads, quota behavior,
and cross-device iPhone transfers remain unverified until a real OAuth project
is configured. The iPhone web client is now implemented; live cross-device
authorization and iOS Safari / Home Screen behavior still require validation.

`npm run build:web`: shared TypeScript checks and the separate web production
build passed. The web shell includes a manifest, four correctly sized Home Screen
icons, deployment headers, and a worker cache version derived from build assets.

`npm run test:web`: 27 isolated browser integration checks passed against the
production build, with a simulated Google Identity Services library and Drive
HTTP responses. This covered persistent local demo, preserving popup user
activation, separation of demo and Google histories, actual Windows Drive-client
reading of phone-produced records, reading Windows-produced records on the phone,
text/image copy and photo preview, prepared file sharing, byte-identical browser
downloads, search, reload and reserved-ID retry, persistent drafts,
absence of OAuth tokens in IndexedDB, account separation, layouts at 320/390/768/
1000/1280/1440px, offline worker loading, queued upload after reconnect, desktop
sidebars, device-details toggle, Enter-to-send, Windows browser sender identity,
right-click actions, resizing without losing drafts, and zero uncaught
browser errors. Additional checks verify a direct system file picker, all-devices
manifests, no routing/category selectors, automatic scrolling after sending while
reading older history and content resizing, and a composer flush with the phone viewport. Clipboard and share APIs were stubbed to avoid changing the user's
clipboard or invoking a native share sheet. No real account or Google Drive upload
was used. These checks were Chromium with mobile emulation and a desktop context,
not a physical iPhone. WebKit's demo/reload check also passed; its mock sign-in
interaction remains unresolved, so a full Safari pass is not claimed.

Native app screenshots are under the ignored `qa-artifacts/` directory.
The portable executable is under the ignored `release/` directory. Earlier
packaging output without the ESM startup fix is replaced by the final build.

Folder-usage checks cover pagination, byte totals, cached polling, forced refresh
after upload, matching UI output, and successful transfers when statistics fail.
iOS 27 status-bar and inset changes are deployed for physical-device retesting;
Chromium emulation cannot verify the system-level Home Screen blur.


## White theme and persistent sign-in update

The Windows and web production builds pass TypeScript checks. The shared white
conversation theme was visually inspected in generated desktop and phone
screenshots. All 37 unit checks, nine Electron checks, and 27 Chromium checks
passed. The phone keyboard check simulates both viewport height reduction and
visual pan; it is not a physical iOS keyboard test.

`node tools/smoke-session.mjs` verifies cookie-based restoration after reload,
draft preservation, sign-out cookie removal, and an unrelated fresh visitor
remaining signed out. Real Google sign-in on the deployed Worker also succeeded,
and reloading the deployed website preserved the authenticated account. That
real check did not send messages or upload files. The server uses manual redirects
for Google fetches after live validation exposed an unsupported redirect mode.
Physical iOS 27 blur, safe-area handling, and keyboard panning remain to be
confirmed on Ethan's phone after the final deployment.

A follow-up regression check simulates a stale shrunken visual viewport and a stale
pan after keyboard dismissal; the closed shell still fills the CSS viewport.

The phone still shows spacing issues on the physical device. A local geometry-only
readout in web Settings is deployed for diagnosis; it reports screen/viewport sizes,
safe-area values, and header/composer bounds without account or message contents.
The browser suite verifies its geometry and lack of private conversation fields.

The physical readout reports screen height 874, inner/client/visual height 812,
safe top 62, bottom 34, shell height 812, header top 62, and composer bottom 770.
Home Screen layout now uses 100lvh outside keyboard editing, a 54px header inset
for this device, and a 30px gap below the composer for the Home indicator. A new
integration scenario supplies these measured platform sizes/insets and checks
full shell height, control clearance, and composer bounds. Ethan confirmed the
top and bottom spacing now looks right on the physical iPhone.

The subsequent compact text update reduces conversation text from 16px to 14px
on phone and 15px to 14px on desktop, plus sender/header/file labels. Mobile
editable text remains 16px to avoid focus zoom; its placeholder is 14px. The
27 browser checks and nine Electron checks pass, including the same measured
Home Screen geometry. A real 1px opaque fixed element at the top provides a
status-bar background for WebKit sampling without adding any layout spacing.
This is a mitigation for the remaining iOS system blur, not a claimed physical
blur fix; it requires another device check. The live page serves the new assets.

Ethan's next screenshot confirms the smaller text is good but the system blur
still covers the header. WebKit LocalFrameView::fixedContainerEdges samples
inside the viewport edge (4px margin) and ignores primary background colours
for boxes 10px or less in either dimension; the 1px strip could not work. It is
removed. The full opaque mobile header is now fixed at the viewport top, with
its existing inset included in its height/padding and its 56px content row
reserved in the chat. All 27 browser checks pass against the rebuilt assets.
The measured scenario checks header top 0/bottom 110, brand at or below 62,
storage top 110 and the unchanged 30px composer clearance. Desktop selectors
and the approved fonts are unchanged. Physical blur verification is pending.

Sources: [WebKit fixed-container sampling](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/LocalFrameView.cpp),
[WebKit fixed-edge tint explanation](https://bugs.webkit.org/show_bug.cgi?id=301756),
[same iOS symptom and fixed-header change in MeshMonitor](https://github.com/Yeraze/meshmonitor/commit/c95a83a088d8a5d227896bda3334bbfd528306ce).

The next physical screenshot still shows blur over the fixed header. A 24px
clearance now moves header controls below the native blur band only for installed
Apple web apps. Detection does not depend on a Safari version token, which can
be absent in Home Screen user agents. With zero top safe inset the clearance is
zero. The measured portrait header is now 134px, controls start at 86px and
storage at 134px; the composer retains its 30px bottom clearance and fonts are
unchanged. This intentionally adds 24px at the top rather than claiming to
disable iOS's overlay. All 27 browser checks passed, including zero-inset
clearance removal. Published Worker version 7b8705cc-2403-4b35-8d32-7de625d8e90f
serves the verified assets. Physical verification remains pending.

The supplied 12:24 screen recording shows the whole chat briefly moving down
as the keyboard opens. The visual viewport's transient offset was applied to
the entire shell. The phone-layout-7 update keeps the shell/header top at zero
and uses visual height plus offset only for the available bottom, capped at the
closed viewport height. The extra 24px header clearance is removed at Ethan's
request, restoring header height 110px and controls at 62px in the measured
402x874 scenario. Font sizes and the 30px composer bottom clearance are unchanged.
All 27 browser checks passed, including several changing keyboard offsets with
header top zero and composer inside the visual bottom. Recording contact sheets
are saved under qa-artifacts/keyboard-recording. Published Worker version
0f2d34ab-6621-43e5-b5c2-44835cd8eae5 serves index-CLrLD5xE.js and
index-BozPCdcS.css, verified by an HTTP fetch. Relay-Web.zip is refreshed.
Actual iPhone animation and native status-bar blur require physical verification;
the browser simulation does not reproduce the iOS system overlay.

Ethan confirmed that re-adding the Home Screen app removes the blur. A fresh
phone-layout-7 readout shows a changed environment: top safe inset 0px, bottom
34px, usable inner/client/visual height 812px, and large viewport/screen 874px.
Relay's shell still extended to 874px with composer bottom 844px, beyond the
812px page. The phone-layout-8 change uses dynamic viewport height for installed
Apple mobile apps reporting zero top inset, retaining large viewport height for
the earlier nonzero-inset mode. The header and bottom padding are unchanged.
All 28 browser checks passed. A new isolated fresh-install scenario supplies an
812px viewport, 874px large measurement, zero top inset and 34px bottom inset;
the shell ends at 812px and composer at 782px (30px clearance), remains visible
while typing, and restores correctly despite stale visual viewport measurements.
The earlier 62px-inset layout and keyboard tests also pass. Screenshot:
qa-artifacts/web-chromium/iphone-reinstalled-insets.png. Published Worker
b89827a4-387f-414c-84e3-5759c4609db4 serves verified index-CSHMJt9u.js;
Relay-Web.zip is refreshed. Physical verification of the new composer is pending.

The shared chat scroll hook now exposes a jump-button visibility flag whenever
the feed is more than 8px above its bottom. Both native and web headers render
an accessible down-arrow button beside search. Clicking it jumps to the newest
messages and restores automatic following; visibility also updates after manual
scrolling and content resizing. All 29 browser checks and 10 isolated Electron
checks passed. The browser check uses real overflowing demo history in desktop
and phone layouts and verifies click/manual-scroll disappearance. Electron also
checks that shrinking content hides the arrow when scrolling is no longer needed.
Published Worker 902b1389-c096-46e2-bcfc-1923c3266e2e serves verified assets
index-CaeB-WUV.js and index-IdHVmd2W.css. Relay-Web.zip is refreshed.

Ethan requested cancelling scrolling inertia when tapping the arrow. The manual
jump now resets the scrolling layer by saving its inline styles, disabling
overflow and momentum scrolling for one rendered frame, jumping instantly,
then restoring the styles and aligning the final bottom. Automatic following
still uses the original non-resetting path. Repeated taps cancel the previous
reset and component teardown restores styles. All 29 web and 10 Electron checks
passed again, now also asserting that scrolling is disabled during the jump
and restored afterward. Native iOS touch deceleration is not simulated by these
checks and needs physical confirmation. Worker version
44010b24-fdb7-4d8d-b939-cb2a73eb70f7 serves verified index-BK3C2Md4.js;
Relay-Web.zip is refreshed.

The portable Windows EXE was rebuilt with the final momentum change. Inspection
of its app.asar verifies bundled index-CMJKhRXN.js contains both the jump button
and scrolling-layer reset. Installed alongside the open version as
%USERPROFILE%\AppData\Local\Programs\Relay\Relay-latest.exe; the existing
%USERPROFILE%\OneDrive\Desktop\Relay.lnk targets it. Installed and packaged
EXE SHA256 hashes match. The running app was not interrupted. A restart through
the shortcut loads the updated UI with the existing Relay account data.

The web composer now explicitly requests inputmode=text and enterkeyhint=send,
with sentence capitalization, autocorrection and spelling suggestions. Mobile
Enter submits instead of adding a newline; Shift+Enter preserves multiline
input and Ctrl/Cmd+Enter still submits. Existing IME composition guards remain.
All 30 browser checks pass, including actual phone-layout keyboard submission
and Shift+Enter draft preservation. The Windows native composer is unchanged.
Worker d9b8d64e-f0c6-4d84-bc4a-735bf2e590bf serves verified index-DG-EqxVu.js,
and Relay-Web.zip is refreshed. Native keyboard visuals need physical iOS
confirmation; these hints do not remove the system form-navigation toolbar.

## macOS desktop test package — 2026-10-13

Built Relay-0.1.0-macOS-Intel.zip with the official checksum-verified Electron
41.10.7 darwin-x64 runtime. The ZIP preserves all 14 framework symlinks and
Unix executable permissions; every entry passes CRC verification. Checked the
Intel x64 Mach-O header, Relay bundle identifier, and app.asar header-integrity
metadata. The app archive contains only desktop source, bundled UI and icons.
Native Mac menu roles and traffic-light controls are selected on darwin.
Mac transfers retain the legacy desktop protocol platform with optional Mac
metadata so deployed iPhone/Windows validators continue accepting them.

TypeScript and Vite production build pass. All 38 unit tests pass (the loopback
OAuth test needs localhost access outside the sandbox). All 10 Windows desktop
integration checks pass with no renderer errors, including exact download
bytes, clipboard, OAuth cancellation, encrypted persistence and isolation.

The archive includes a one-time local ad-hoc signing/verification command for
personal use. No Apple account or certificate is included. No system security
settings are changed. Mac runtime launch, signing, Keychain and live Google
authentication remain unverified until the user opens the app in their VM.

## iPhone Xcode source preparation — 2026-10-13

User reports Xcode 26.6 (17F113), macOS 26.7.1 and an iOS 27 phone. Node and
CocoaPods are missing in the guest. Added a Mac preparation script that installs
the official precompiled Node 24.21.0 with checksum validation, installs
Homebrew/CocoaPods if needed, installs locked npm dependencies, checks source,
generates the iOS workspace and opens it. It deliberately does not operate
Apple login, signing, trust, Developer Mode or VMware USB prompts for the user.

The Expo config plugin pins Node's absolute Mac path and makes the shared Run
scheme use Release so the installed app embeds JavaScript. An idempotence test
verifies this, preserves the Debug Test action and checks shell quoting.
Both command scripts pass Bash syntax checking. Source lint/typecheck pass;
the iOS JavaScript/assets export succeeds (1178 modules). Expo prebuild config
resolves Relay, dev.relay.transfer and all config plugins successfully, with
no App Group/iCloud entitlements in the app configuration. SDK 57's CLI skips
iOS project generation on Windows, so the ZIP ships source and generates the
native project on the user's Mac. No Pods, native compile, signing or physical
iPhone installation is claimed successful yet. Google Drive integration is
still pending in this first native build.

The first guest preparation run verified and installed the official Node
24.21.0 darwin-x64 archive successfully, then stopped because Homebrew's current
installer rejects Intel macOS. Replaced that dependency with pinned ruby-build
v20261013 (bundled source SHA256 checked), a private Ruby 3.3.12 build with
checksum-verified YAML/OpenSSL sources, and CocoaPods 1.17.0 via RubyGems.
The setup needs no administrator account or system Ruby changes. Compile
parallelism is capped at four to leave memory for the VM and Xcode. Bash syntax
checks pass; actual Ruby compilation still needs the guest rerun. The corrected
source ZIP replaces the previous package and reuses the successful Node install.

## Updated Claude website design — 2026-10-13

Applied the newly supplied orange/white/black HTML reference to the website only.
Comfortaa is bundled locally with its OFL license. The stream runs beneath the
frosted header/composer; ResizeObserver measurements maintain content padding
and inset the scrollbar, including growing drafts and iPhone safe areas.
Copy/Share and per-attachment Copy image/Download/Share live in top-right tools:
hover/focus on desktop, always visible 36px controls on touch devices.
Successful copies briefly show a check. New-card/failure motion is transient;
hydrated history is not animated, and reduced-motion turns effects off.
File sharing preserves a second tap if Safari's activation expires while the
file loads. Whole-window drops and pasted files enter the real send queue.
The existing Drive v1 format, multiple attachments, OAuth Worker, offline queue,
retry identity and scroll-momentum cancellation remain compatible. This is a
website UI update, not a migration to the brief's different JSON schema or a
new device heartbeat/changes.list sync engine. No Mac, Windows or iOS package
was built or published for this request.

Validation: TypeScript/Vite build passes; 34 Chromium integration checks pass,
including protocol compatibility, exact file bytes, clipboard/file share,
reading-position preservation, visible touch tools, keyboard/safe-area layout,
drop/paste sending and no renderer errors. Separate WebKit layout checks pass
for sending, light/dark appearance and 320–1440px composer bounds. The full
WebKit Google mock suite stalls at its synthetic login callback, so live iOS
Google authorization is not claimed tested here. Visually inspected both
Chromium phone and WebKit dark-mode captures.

## Windows orange design update — 2026-10-13

Updated the Electron renderer to the website's Comfortaa/orange palette, single
stream, frosted overlapping bars, transient new-message motion and hover/focus
actions. Native Windows menus/controls, file dialogs and Google PKCE loopback
login remain in place. The jump arrow still cancels scrolling inertia. Dropping
or pasting files now sends via the existing outbox. Fixed stageBytes retaining
the temporary UUID in the displayed filename; original names now survive send
and restart. Existing Drive manifests and encrypted profile remain compatible.

Electron has no navigator.share here. Added a small .NET Framework WinForms /
WinRT helper using IDataTransferManagerInterop, which opens the user-controlled
Windows share sheet. Text and actual selected files travel on stdin, never in
shell arguments. Files are validated and copied/streamed into a private cache;
expired UUID cache folders are removed only inside that cache, with symlinks
excluded. The helper does not select recipients or send to another person.
Package configuration unpacks only the helper executable so Windows can launch
it from the portable application's resources. Native helper compilation uses
the installed Windows SDK metadata and framework compiler; users need neither
Xcode, Node nor a compiler to run the executable.

Validation: build passes, 43 core tests pass, and 14 isolated Electron UI checks
pass (picker/save bytes, search, restored history, OAuth handoff, sandbox,
drop/paste and safe link opening). Native share-sheet API opens with harmless
test text; the helper's real WinRT data packages verify exact text, web link and
file path without selecting a recipient. Clipboard API calls are mocked in UI
checks. An attempted diagnostic reading the pre-existing clipboard was rejected
by automatic approval review; no workaround was used to read that clipboard.
Visually inspected the Windows stream capture. No live Google account sign-in
or actual recipient delivery is claimed tested in this update.


## Cloudflare floating header update - 2026-10-13

Applied the latest Claude files to the website only: two separate frosted boxes,
a white logo tile, numeric Drive usage with connection check/X, inline search
that Escape closes and clears, single-turn refresh motion, and moon/sun icons
based on the effective theme. Removed device presence, avatars and sender device
names from the website stream. Device IDs and the existing Drive v1 protocol
remain internal for compatibility. Header gaps pass pointer events to the feed.
On small phones search wraps within the right box while all four action icons
stay together; measured header height keeps the feed padding correct.

TypeScript/Vite build, 35 Chromium integration checks, and WebKit mobile layout,
sending and theme checks pass. Covers 320-1440px widths, touch tools, inline
search, Home Screen safe areas, keyboard transitions, scroll momentum, exact
file downloads, offline queue and account isolation. Visually checked WebKit.
Deployed version 3b86ba78-e661-4787-9f57-d3726fff75cb. Live checks confirm new
JS/CSS, two floating boxes, phone search and persistent Google auth config with
no renderer errors. Real iOS Google sign-in was not exercised. No native app
packaging or native app edits were performed after the Cloudflare-only steering.


## Cloudflare full-width fix - 2026-10-13

Removed the website shell's 860px maximum width and centered margins. It now
fills the viewport with the existing 16px desktop / 10px phone glass gutter.
TypeScript/Vite build, 35 Chromium integration checks and WebKit layout checks
pass. Responsive verification now covers 320-2560px widths and asserts the shell
fills each viewport. Live 1920x1080 geometry verified after deployment, version
e8f33695-1419-45f0-ae51-401c02f4b95f. Native app packages were not updated.


## Cloudflare responsive workspace - 2026-10-13

Replaced overlapping floating header boxes with one compact header below 900px.
At 900px controls move to a left navigation rail; at 1280px a right Recent files
panel appears. Files derive from current-account attachment history, newest
first, deduplicated and limited to 20. Selecting a recent file opens the existing
copy/download/share menu. No public file links or extra background downloads.
Search/query, drafts and theme persist as controls move across breakpoints.

The conversation scroll viewport is now bounded below the measured header and
above the composer. Scrollbar track margins no longer attempt to offset a full
height scrollbar underneath those surfaces. This prevents header overlap artifacts
and clipped track ends, including when search expands or the composer grows.

Build, 36 Chromium checks and WebKit responsive checks pass at 320-2560px.
Includes real mocked-Drive recent-file actions, chronological ordering, safe
areas, keyboard pan/shrink, offline queue, sharing, exact download bytes, scroll
momentum cancellation and draft preservation across layout changes. Inspected
phone and desktop renders. Live 390/1000/1920px layout and auth configuration
verified after deployment bdaefd77-c638-4194-925f-67f7e7ddc345. Website only;
Windows, Mac and iOS native packages were not rebuilt.


## Cloudflare matching sidebars - 2026-10-13

Both sidebars use a shared 304px width (previously left 196px / right 280px)
and matching 24px by 18px padding. Medium windows retain the same left-rail
width; the existing small-window breakpoints still hide rails on phones.
Build and WebKit responsive checks pass at 320-2560px. Verified live matching
304px widths and equal heights at 1280/1440/1920px with no horizontal overflow.
Deployment: 0022bf06-b00b-4085-aeb3-57d1dc6c9aec. Website only.


## Cloudflare split-header restoration - 2026-10-13

Restored the narrow-window header's separate frosted logo tile, name/status box
and controls box with a transparent gap. Search expands inside the controls box.
Kept the bounded conversation scrollbar and equal 304px desktop sidebars.
Build, 36 Chromium checks and WebKit 320-2560px checks pass. Live checks confirm
split surfaces and contained search at 320/390/768px, with equal desktop sidebars.
Deployment 296227e5-65fc-4c1b-8f26-5ef849b6ab65 also includes the icon files
already added to web/public/icons and referenced by the website before this edit.


## Native iOS Xcode source package - 2026-10-13

Created ios-native/ as a self-contained SwiftUI/UIKit project. This replaces the
local-only Expo preview in release/Relay-iOS-Xcode.zip; the existing mobile/
preview remains in the repository. No CocoaPods, Homebrew, Node or remote Swift
packages are needed. Included public iOS OAuth client configuration, Comfortaa
font/license and the supplied fullbleed 1024px app icon.

Implemented ASWebAuthenticationSession + PKCE/state verification, narrow
Drive-file scope, Keychain credentials, refresh tokens, account-isolated local
records/drafts, reserved-ID manifests, resumable upload sessions, offline queue
and Retry, foreground polling, immutable manifest cache, on-demand streaming
file downloads, exact byte-count validation and original filenames. UI has
split glass header, native UITextView without browser accessory controls,
photo/file picking and image paste, touch copy/download/share, native Save to
Files, lazy thumbnail previews, theme/search and jump momentum cancellation.
The existing website/Windows v1 wire protocol and folder markers are preserved.
No website or desktop deployment was performed for this request.

Native project generation and packaging: tools/package-native-ios.py. The
existing tools/package-ios-source.py dispatches to it to avoid overwriting this
artifact with the obsolete Expo preview. ZIP contains Relay.xcodeproj plus
Prepare Xcode.command and Export Unsigned IPA.command. Export targets Release,
iphoneos and arm64, builds unsigned, verifies the app and packages Payload into
output/Relay-unsigned.ipa. No signing account/profiles/client secret included.

Validation: six Swift files pass a Swift grammar parser; project passes the
OpenStep Xcode parser with six build sources and valid target/configuration
references; scheme/plist/asset/font checks, Bash syntax and ZIP integrity/exact
source checks pass. Protocol fixture passes the actual desktop contract. Full
Swift semantic compilation, native UI execution, real Google authorization and
Sideloadly installation remain to be exercised in the user's Mac VM/iPhone.

## Native iOS 1.0.1 phone fixes - 2026-10-13

User confirmed the original project built and installed after fixing the
Drive.commit metadata method shadowing. Their device report identified slow
rendering, missing jump control, initial scroll position, keyboard overlap,
search focus and appearance controls. Updated native source only; website and
Windows/macOS packages are unchanged.

KeyboardLayout pins the hosted content to UIKit's keyboard layout guide and
disables duplicate SwiftUI keyboard avoidance. FeedScrollState observes the
actual scroll view offset/size instead of a lazily instantiated bottom marker,
updates button visibility only on threshold changes, and cancels live pan and
deceleration on a jump. App open/foreground and account changes follow latest;
new messages preserve reading position when scrolled up. Header has Search,
conditional down arrow, Refresh and Settings; search takes focus immediately.

Removed repeated history sorts/per-row filters/date formatter construction and
live blur layers. Restores history and decodes/copies photos off the main actor.
Draft/poll history encoding runs in background with a snapshot revision/account
guard to prevent a stale save overwriting newer data; upload checkpoints remain
synchronously durable.
Uses six concurrent manifest downloads per batch, publishes recent messages
before older history completes and persists immutable manifest-to-record cache
IDs for subsequent launches. New cache field is optional for old snapshots.
Draft flush is guarded during asynchronous account restoration so it cannot
overwrite history with the temporary empty snapshot.

Seven Swift files pass the Swift grammar parser. Generated OpenStep project
parses with seven build sources; plist/scheme/resource/source ZIP checks pass.
The VMware download bytes match the new ZIP. This is source validation, not an
Xcode semantic compile or on-device latency/keyboard/scroll test. Version 1.0.1,
build 2 must be rebuilt/sideloaded and exercised on the user's phone.

## Native iOS 1.0.2 six-message pagination - 2026-10-13

Replaced the all-message list/download loop with a single Drive files.list page
(pageSize 6, newest first) followed by at most six concurrent manifest reads.
Initial connect and foreground polls request the latest page only; loadOlder
alone consumes nextPageToken. MessageHistory preserves expanded history and its
cursor when live updates arrive. UIKit scroll observation triggers older loads
only after user upward scrolling near the top; an explicit button handles short
feeds and loaded-history search. Existing visible row ID/offset is captured just
before insertion and restored after the prepend, rather than jumping to bottom.

Persistent recent snapshots contain six records. Earlier cached records move
to separate account-scoped JSON files with a lightweight ID/date index and are
read on demand, including offline. The old all-history JSON is migrated once;
outbox/upload sessions and draft/staged files remain intact. Routine foreground
sync no longer calls Drive usage/list-all; usage refresh is explicit in Settings.
No website, Windows or macOS package changes/deployments were made.

Added Foundation regression fixtures compiled from the actual MessageHistory
and Models sources via Check Pagination.command. Export runs them automatically
before Xcode builds, recording pagination.log. They cover cached six-message
startup, no history expansion during repeated polling, six older per append,
chronological deduplication, cursor preservation/new messages, offline reconnect
and old-snapshot decoding. They require the Mac SDK and have not run on Windows.

Windows checks: Swift grammar parses all eight app sources and the regression
fixture, generated project/source membership and ZIP/resource integrity checked;
Bash syntax and exact download bytes checked. Full semantic Xcode compilation,
fixture execution and on-device scrolling still run in the user's Mac VM/iPhone.
Version 1.0.2, build 3.
