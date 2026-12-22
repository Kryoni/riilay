# Website → native iOS coverage

Baseline: Cloudflare version 981c7876-66b9-473d-aa03-d3704d159d97,
2026-10-14T19:41:36.076438Z. Verified live assets index-DXVISm1C.js and
index-DL-6QV3K.css match the local web build. Website files were not modified
or redeployed for this iOS package. This list maps implementations; it does
not claim device testing has already passed.

| Website system | Native implementation |
| --- | --- |
| riilay icon, mark, wordmark, Comfortaa, orange aurora | Bundled app icon, luminosity-aware wordmark/mark PNGs and shared aurora CSS; iOS uses Apple's system font by request (website retains Comfortaa) |
| Unified compact header and full-width expanding search | Native clear Liquid Glass over a feed that scrolls behind both bars; Search / Recent Files / Settings with ten-point gaps; focused expanding search and one clear/close |
| Reduced transparency | Live UIKit accessibility preference controls native opaque bar fallback and the embedded message surfaces |
| Responsive left navigation and recent files | Compact main header; unchanged native Recent Files sheet on phone/iPad |
| Google sign-in gate, permission disclosure, privacy/terms | Native ASWebAuthenticationSession + PKCE/state, account disclosure, embedded policy sheet without external return navigation |
| Same account/folder across clients | Existing public iOS OAuth client, drive.file scope, relayRoot folder and v1 manifests; legacy folder renamed in place |
| Profile/name/email/photo, access information | Native Settings profile, exact permission text, manage-Google-access link |
| Sign out and disconnect | Confirmation with unsent count; local account caches/drafts cleared, Drive retained; disconnect revokes Google access |
| Appearance system/light/dark | Native settings; no header sun/moon |
| Rich website/YouTube previews | Shared website link cards, image/favicon/title/description, embedded text links (up to three), command detection, privacy toggle, same Cloudflare service |
| Preview security/cache | Independent ephemeral session, HTTPS/public endpoint checks, sealed same-origin image proxy, no Google credentials, five-minute bounded metadata cache |
| Text/files/photos/videos | Website composer with native keyboard host, streaming original files, Photos picker with video support, Files picker, image paste, native drag/drop |
| v1 compatible file transfers | Unlimited native selection split into records of twenty, 5 TB per-file ceiling, four-MB upload chunks and resumable sessions |
| Durable draft and offline retry outbox | Account-private disk snapshot and original files, reserved Drive IDs before upload, retry checkpoints, reconnect processing |
| Latest conversation / older history | Six cached/newest messages first, measured main-screen bottom anchoring, six-message older pages only on scrolling/pulling toward older messages |
| Search, copy, jump down | Loaded text/file-name search plus gesture-driven older-page search, copy text/image, native latest arrow cancelling momentum |
| File preview/download/share/open Drive | Downsampled lazy image previews, original photo view, Quick Look document/video preview, Save to Files, outgoing Apple share sheet, open Drive |
| Recent files | Latest twenty attachment metadata records, all native attachment actions and deletion |
| Folder usage and storage limit | Native progress/over-limit display; shared relayStorageLimitBytes, MB/GB/TB decimal input, unlimited option |
| Automatic make-room and age cleanup | Same folder properties/constraints, oldest server-created groups first, pending sends protected, impossible plans rejected before make-room deletion |
| Trash/permanent cleanup | Explicit permanent acknowledgement; attachment-first removal and manifest-last retry semantics; eligible trashed transfers handled; other Drive files excluded |
| Manual transfer/file deletion | Explicit mode-aware confirmation; linked ID/role/version validation; single-file deletion patches remaining text/files; whole message deletion |
| Cross-device mutable history | Drive changes cursor and modified-time/size manifest revisions invalidate old cached contents and remove deleted records |
| Foreground sync | Active five-second / idle thirty-second refresh, no overlapping store sync, inactive polling paused |
| Native keyboard and scroll fixes | UIKit keyboard layout guide, native composer/no browser accessory, immediate search focus, preserved prepend position, lazy thumbnails |
| Incoming Apple Share Sheet (new) | Embedded RiilayShare.appex; shared App Group inbox and Keychain; editable text/link/files, direct resumable send or truthful durable retry, exclusive process locks |

## Platform behavior

- Native permissions/pickers and Save to Files replace browser APIs. iOS handles
  external links with the system browser and file previews with Quick Look.
- Search intentionally follows the existing six-message lazy-loading requirement;
  it does not silently download the entire history when typing.
- Like the website, automatic cleanup/sync runs while a client is active, not
  while every device is closed. A share extension has an iOS-controlled lifetime;
  durable retry is the fallback rather than a promise of unlimited background run.
- Share targets require matching provisioned App Groups. Runtime diagnostics and
  a separately verified Xcode signing export are included; a copied entitlement
  alone does not grant access. See README.md.

## Device acceptance checks after building

1. Upgrade over the installed app; confirm existing account, history, draft, and
   device ID survive. App starts at newest six and does not prefetch all history.
2. Scroll upward/prepend, jump down during momentum, search/clear, type with keyboard
   visible, change theme, rotate and test iPad/sidebar layouts.
3. Send text, a zero-byte file, image, video, and multiple documents; verify original
   names/bytes on the website. Interrupt and resume a send without duplicates.
4. Share a Safari URL, selected text, photo/video, and Files document from other
   apps; check current account, direct send, offline Saved for retry, reopen resume,
   and simultaneous app/extension delivery. Check signed App Group diagnostics.
5. Toggle previews; verify embedded HTTPS links/YouTube work and command blocks do
   not fetch previews. Check fallback links when preview service is unreachable.
6. Set folder limit, try oversized transfer, make room oldest-first, test retention
   using disposable transfers, verify Trash versus permanent confirmations and
   partial-file deletion sync across clients. Restore default settings afterward.
7. Verify signout/disconnect never removes saved Drive files; another account must
   never receive the previous account's queued shares, history, or credentials.

## 1.1.1 follow-up

Signed-out workspace controls and local demo are removed. Main UI assets,
colors and surfaces follow the current website CSS. Terms/Privacy are embedded
HTML copies with contact email and riilay team attribution, not a full personal
name. Automatic setting persistence, native anchored attachment menu/camera,
Save to Photos, animated jump, one search close button, and direct Drive-app
routing are implemented. Share extension activation and installed-bundle
checks are improved. These phone-only behavior/layout changes still require
real iPhone testing after the Mac build.


## 1.1.2 main-screen correction

The main screen now uses locally bundled website UI in WKWebView with a small
native action/state bridge. This replaces the separate SwiftUI approximation.
The native Drive store, Google authentication, durable history/outbox, file and
photo pickers, camera, original-byte export/Photos saving, share extension and
Settings/Recent Files remain native. Search and composer now use the website
CSS and assets directly. A context menu preserves transfer/file deletion without
adding extra permanent toolbar icons. Source and input hashes are included in
MainScreenSource/provenance.json. Only WebUI is exposed to the local file reader;
preview scheme requests are restricted to loaded attachment IDs and bounded
thumbnails. Metadata previews use the independent native preview service.

This package is checked on Windows with TypeScript, real WebKit rendering,
scroll/pagination/keyboard-height regression cases, project/resource validation
and Swift syntax parsing. Apple SDK compilation and physical iPhone behavior
still need the included Xcode export command and device acceptance checks.


## 1.1.3 full-window layout

The UIKit keyboard host disables its SwiftUI container-safe-area crop. The
WKWebView paints the website background across the full physical window, and
reports safe top/left/right/bottom intersections to the control layout. Raising
the view above the keyboard naturally removes its bottom/home inset. The
composer's outer bottom gap is four points instead of ten. The conversation
viewport no longer clips the overlay scrollbar through a rounded corner.
