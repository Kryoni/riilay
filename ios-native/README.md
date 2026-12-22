# riilay Native iOS 1.1.25 (build 30)

Native SwiftUI/UIKit services, a bundled website main screen, and an embedded
iOS Share extension. This ports the
website version 981c7876-66b9-473d-aa03-d3704d159d97 deployed on October 14,
2026 at 19:41:36 UTC. See WEBSITE-PARITY.md for the feature mapping.

No Node, Homebrew, CocoaPods, Expo, or third-party Swift package is
required. Xcode compiles this source into a physical-iPhone app and IPA.
The main bundle ID stays dev.relay.transfer and uses the existing Google iOS
OAuth client. Existing account data, device ID, drafts, and Keychain credentials
are migrated in place. Keep the installed app when updating.

## 1.1.25 upload startup and small-file fast path (riilay Build v25)

- Queue delivery runs before change polling, latest-history refresh and optional
  periodic cleanup. Required per-send storage/cleanup checks remain before upload.
  Sends queued during delivery are drained without waiting for the next poll;
  sends arriving during the final refresh schedule another pass after success.
- New files up to 5 MiB upload metadata and bytes in one multipart POST after
  checking the reserved ID. Larger files and saved sessions keep resumable upload.
  Ambiguous multipart retries reuse their reserved ID and verify any 409 conflict.
  Source reads are bounded, with size validation before sending any content.
- Newly committed messages remain visible if Drive's first history listing lags
  their upload. Explicit remote deletions still win; cleanup never resurrects them.
- Check Uploads.command compiles the production Drive.swift with test-only auth
  and an injected offline transport. It covers small/empty/boundary files,
  conflicts, interrupted small sessions, larger chunked sends and truncated files.
  Both export scripts run it before Xcode builds the app and Share extension.
- Windows can verify grammar and package integrity, not execute the Apple SDK
  checks or measure iPhone throughput. No measured speed-up percentage is claimed.

## 1.1.24 stable history and native jump arrow (riilay Build v24)

- Video hold menus no longer include Play Video. Tap a video to start inline,
  then tap again for fullscreen; file metadata/save/share actions remain.
- The jump arrow is a native foreground glass control above video playback,
  positioned from the composer geometry. Movies no longer have rectangular
  arrow cutouts exposing their old poster. Entry/exit animations remain.
- Loading feedback is outside the message flow. Native state updates commit
  and restore the reading anchor synchronously before paint; media resizes
  restore it in ResizeObserver before a queued scroll can capture a shifted row.
- Regression checks include loading start/end and early-scroll/late-media events,
  sampling the visible row on each rendered frame. Native optics need iPhone QA.

## 1.1.23 native-only full-screen video controls (riilay Build v23)

- Inline video expands directly into AVKit without a riilay navigation bar,
  extra Close button, Share button or Video title. The system player keeps its
  native controls and dismissal returns to the existing inline playback position.
- Videos opened from Recent Files or hold-menu previews also hide riilay's sheet
  toolbar while AVKit is full screen, restoring it when leaving full screen.
- Native presentation and dismissal require iPhone verification.

## 1.1.22 inline video playback (riilay Build v22)

- Tap a video poster to play inside its message. Tap the playing message again
  to expand to a full-screen native player at the same position. Close returns
  to the message; Pause/Resume remains available inline.
- Only one inline video plays. Leaving the screen, backgrounding or scrolling
  completely out of view pauses it. Filtering/deleting its row or switching
  accounts disposes it. Long-press actions and hidden video metadata remain.
- Originals download on first play via the existing authenticated native cache.
  File paths, movie bytes and OAuth credentials do not enter JavaScript. Geometry
  updates track the message, and the jump arrow/notices stay visible above it.
- Native playback, clipping and fullscreen transitions need Mac/iPhone testing.

## 1.1.21 clean video and document messages

- Video messages show their poster/play button without a repeated filename,
  icon or size row. The native hold menu shows that information in its header,
  matching image messages. Play, Save to Files, Share and Drive actions remain.
- Document attachments retain icon, name and size directly on the outer message
  card. Their inner rectangle/background/border is removed; the icon's small
  tile remains. Recent Files, Settings and the website are unchanged.

## 1.1.20 bitmap menu previews and video viewing

- The supplied six-second recording shows a separate image layer persisting over
  the scrolling conversation. Context-menu images now come from WKWebView's
  bitmap snapshot API inside a UIKit-owned preview controller. The source anchor
  contains no image or WebKit layers, so restoration cannot leave an image behind.
- Video attachments display poster thumbnails with play controls in messages and
  Recent Files. Tap to open a native AVPlayerViewController sheet with playback,
  scrubbing, Close and original-file sharing. Playback pauses on dismissal.
- Remote posters use Drive's authenticated thumbnail API; rendering a video card
  does not download its original movie. Originals download/cache only when opened.
  Local videos generate a small frame poster off the main thread. Missing posters
  retain a tappable Play placeholder. Account changes clear cached posters.
- Photo Library accepts images and videos, importing originals via files rather
  than loading a whole movie as Data. Existing image/file actions are retained.
- Native preview disposal, codecs and AVPlayer UI require Mac/iPhone validation.

## 1.1.19 preview dismissal and stable history reading

- One owned, noninteractive snapshot supplies both context-menu highlight and
  dismissal. It is removed when the dismissal animator completes and when the
  screen is torn down; session IDs prevent an older cleanup clearing a new menu.
  Dismissal never creates another snapshot. Native lifecycle needs iPhone testing.
- History requests no longer save a stale screen offset. Just before older rows
  are inserted, stop inertia and capture the row currently being read. Keep that
  row anchored through insertion and later image/row resizing. Fresh scrolling
  updates the anchor; explicit jump-to-latest clears it.
- Programmatic anchor adjustments cannot trigger additional history requests.
  Initial six-message loading, gestures, keyboard layout and native menus remain.

## 1.1.18 notice placement and grouped image previews

- Main-screen notices appear 32 points below the measured header, beyond the
  status blur's fade. Native copy/save notices and WebUI feedback share one
  visible notice instead of drawing through native glass. Expanded search and
  safe-area changes update the position. Signed-out notices keep native display.
- Context previews for grouped attachments use only the selected image/tile,
  preserving its file ID and corner radius. Single-attachment messages still
  highlight their whole message, including timestamp and caption.
- No website, Settings or Recent Files changes. UIKit menu optics and SDK build
  still need Mac/iPhone verification.

## 1.1.17 arrow touch completion and glass message cards

- Jump-to-latest now activates on the completed click, consumes that event and
  does not remove its touch target during finger-down. This prevents an image
  beneath the arrow from receiving the remainder of the same tap. Exit animation,
  inertia cancellation, keyboard anchoring and Reduce Motion remain intact.
- iOS sent/received cards use matching translucent fill, blur, edge, shadow and
  24-point rounding instead of solid orange sent cards. Alignment and the accented
  You label distinguish local messages. Inner document tiles use subtle surfaces;
  image previews retain the full image without a repeated metadata tile.
- Message materials are styled in the bundled WebUI; UIKit still supplies native
  glass for the bars. Reduce Transparency makes all message cards opaque.
- Website, native Settings and Recent Files remain unchanged by this release.

## 1.1.16 native search, image viewer and menu presentation

- The jump arrow shrinks/fades away on tap while the scroll animation continues.
  Fresh scrolling cancels the jump and can restore the arrow. Reduce Motion skips
  the transition. Its composer-relative position is retained.
- Recent Files has an always-visible native search field filtering its loaded
  filenames, with a no-match state and existing refresh/actions preserved.
- Conversation and Recent Files images share a native sheet with an explicit
  Close button, pinch and double-tap zoom, medium/large heights and original-file
  sharing. Image decoding runs off the main thread with a bounded preview size.
  Other file types keep Quick Look. Recent thumbnails open the original file.
- The native plus menu button is a sibling of the glass composer rather than a
  child of its effect view, so its source presentation isolates just that button.
  Menu order remains Photo Library, Choose Files, Take Photo.
- SDK build, native search, zoom/sheet and menu lifting need Mac/iPhone validation.

## 1.1.15 Drive handoff and composer-anchored arrow

- Open in Google Drive uses the Drive-specific URL route with the complete
  file/folder URL. Failed handoffs stay in riilay and report the problem; no web
  fallback is opened. Google Drive's installed-app routing needs device testing.
- The jump arrow is now a child of the composer area, placed 14 points above
  its actual top. It follows keyboard, multiline input, staged attachments and
  safe-area changes without assuming a screen-bottom offset.
- Main-screen image/menu behavior, native Settings and Recent Files are retained.

## 1.1.14 image details and gradual status blur

- Extends the status blur behind the header and 24 points beneath it, with six
  opacity stops easing the fade over most of its height. Reduce Transparency
  still uses the native opaque system material.
- Image messages show the image without a filename/icon/size tile. Image details
  now appear as a nonselectable native menu header on hold. Document tiles retain
  their existing name, icon and size. The whole-message preview is preserved.
- Plus menu order is Photo Library, Choose Files, Take Photo. UIKit's fixed
  menu ordering keeps the same visual order above the composer.
- Website, native Settings and Recent Files are unchanged. Native optics and menu
  presentation need iPhone verification; Apple SDK compilation needs the Mac.

## 1.1.13 full-window message edges

- Removes safe-area padding from the feed's containing viewport. The conversation
  now fills the actual window, including behind the status bar and home indicator.
  Only the floating header/composer are inset; first/latest message padding still
  keeps those messages readable at the scroll limits and above the keyboard.
- Adds a noninteractive native system blur behind the time/battery region. A
  mask on the effect view fades the blur toward the floating header; the effect
  view and its ancestors stay at alpha 1. Reduce Transparency uses a solid system
  surface instead. No bottom mask cuts messages off beneath the typing bar.
- Retains control spacing/order, clear native glass, system fonts, native input,
  gesture history, Settings and Recent Files. Website files are unchanged.
- Browser checks verify full portrait/landscape viewport coverage and actual
  message visibility at the top and bottom edges. Native blur rendering, device
  safe-area behavior and SDK compilation still need Mac/iPhone verification.

## 1.1.12 native transparency and bar layout

- Clear native UIGlassEffect surfaces show the content behind the header and
  compact composer. The conversation scrolls under both bars; measured padding
  keeps the initial/latest messages clear of the controls at the scroll limits.
- UIAccessibility.isReduceTransparencyEnabled is read on launch, system-setting
  change and app activation. When enabled, native bars use opaque system
  backgrounds. When disabled, native clear glass returns. The live preference
  also reaches the embedded message surfaces rather than relying on WebKit's
  support for the reduced-transparency media query.
- Header order is Search, Recent Files, Settings, with ten-point gaps. Context
  menu targets exclude the areas obscured by the floating bars.
- Keeps the SDK-correct corner API, system font, keyboard handling, six-message
  gesture history, native Settings and Recent Files. Website files are unchanged.
- Browser layout/bridge checks run on Windows; actual native optics, live device
  accessibility switching and SDK compilation need Mac/iPhone verification.

## 1.1.11 SDK build correction

- Corrects the build 15 compiler error reported from Xcode 26.6 / iOS 26.5 SDK:
  UICornerConfiguration has no member fixed. The fixed radius belongs to
  UICornerRadius and is passed through .corners(radius: .fixed(Double(...))).
- Preserves native Liquid Glass, appearance, typing and gesture history loading.
- The source/project checks pass on Windows. SDK compilation must be rerun on
  the Mac; this release does not claim a successful Mac build yet.

## 1.1.10 changes

- The header and compact composer use native UIVisualEffectView surfaces with
  UIGlassEffect(.regular), interactive glass and system corner configuration on
  iOS 26 and later, including iOS 27. Older supported iOS versions use native
  thin material. The glass follows system appearance and accessibility settings.
- Native brand artwork, header controls, search/close, message placeholder,
  typing, Send and the existing attachment menu live above the glass in its
  contentView. The HTML bar paint, blur and duplicate accessible controls are
  hidden; its measurements still coordinate feed space and keyboard layout.
- Removed both Load 6 older messages buttons. History still loads six at a time
  when scrolling toward older messages. A pull at the top also works for short
  conversations and empty/short filtered searches without fetching on launch.
- Kept system fonts, the compact composer, keyboard-on-Send handling, native
  Settings, Recent Files and share/signing behavior. Website files are unchanged.
- Browser checks cover gesture pagination and native bar geometry/bridge paths.
  Real glass rendering, touch response and keyboard gestures require a Mac SDK
  build and physical iPhone verification; Windows cannot run UIKit.

## 1.1.9 changes

- iOS uses Apple's system font for the conversation, composer, search, sign-in
  text and native attachment labels. The riilay logo stays its original artwork.
  Website styles and deployment are unchanged.
- The conversation has square clipping and no curved shadow strip below its
  header. Header and composer share a translucent, blurred glass surface in
  light and dark appearances, with a solid Reduce Transparency fallback.
- The single-line composer is about 46 points tall, with 17-point system text;
  it still expands for multiple lines and staged attachments.
- Send is a native UIKit control over its existing visual icon. It commits the
  latest editor text and queues the message without moving first responder to
  WebKit, so typing can continue with the keyboard open. Pull-down dismissal
  remains available and Send does not force a dismissed keyboard to reopen.
- Share-extension signing requirements are unchanged. This update does not
  resolve missing App Group provisioning. Physical keyboard focus still needs
  verification on the iPhone after the Mac SDK build.

## 1.1.8 changes

- Native context-menu hit targets still identify the selected file, while the
  highlight uses its entire visible message card: timestamp, caption, attachments
  and filename rows. The arbitrary 150-point preview crop is removed.
- The conversation clips scrolled cards at the leading rounded top corner.
  Its trailing edge remains square so the overlay scrollbar cannot be cut off.
- The composer stages media from attributed-text insertion/replacement and final
  text-paste callbacks, in addition to normal Paste and NSItemProvider delivery.
  It also extracts inline attachments before saving a plain draft. Image bytes
  are read directly when available, preserving caption text and UTF-16 cursor
  positions, and successful staging reports Attachment added.
- Mac Foundation checks now cover attachment ordering, caption/emoji preservation
  and cursor remapping. They run as part of the export script. UIKit paste and
  physical context-menu rendering still require checking on the iPhone.
- The build 12 startup correction (confirmed working by the user), native menu
  appearance, Settings and Recent Files are retained.

## Earlier 1.1.7 startup patch

- The message editor uses UITextView's designated initializer directly. Paste
  handling is configured after construction, without replacing UIKit's paste
  configuration during initialization. Image/text provider paste remains supported.
- Native context-menu registration waits for an attached window and measured
  layout. The optional edit menu is created only when requested, on a separate
  host, with guarded presentation and teardown rather than forced unwrapping.
- The user confirmed build 12 launches successfully after the build 11 crash.
  No device crash report was available to establish its exact cause. Install
  over the existing app to preserve local drafts, files and account state.

## Earlier 1.1.6 changes

- A native composer scroll view uses UIKit's interactive keyboard dismissal.
  Pull down on the typing field/bar to lower the keyboard; Plus/Send retain
  separate hit targets. Long drafts retain their own scrolling.
- Share actions open at the medium system-sheet height with expansion available.
  The incoming Share extension requests a shorter height with a flexible editor.
  File export and tapped-file Quick Look keep their normal system presentation.
- Plus is a native UIButton/UIMenu with Take Photo, Photo Library and Choose
  Files. Hold/right-click uses UIContextMenuInteraction with the visible card's
  bounds and native actions. Keyboard/VoiceOver actions use UIEditMenuInteraction.
  Caption copy/share actions live in a submenu; Open original is removed from
  the actions menu. Tapping a file/photo still previews it.
- The message field accepts keyboard-suggestion item providers as well as normal
  Paste. Media are staged as attachments, retaining original file representations
  when supplied and decoding UIImage-only clipboard providers as a fallback.
  Normal text paste remains text, and files never become inline text attachments.
- Settings, Recent Files and the main screen appearance are retained. Native
  interactions still need a Mac SDK build and physical-iPhone verification.

## Earlier 1.1.5 changes

- Native UIKit message/search editors replace the web form responders, using
  the same font and measured field positions. Their accessory views and input
  assistant groups are empty, removing WebKit's previous/next/done row while
  retaining normal typing, suggestions, selection and pasted images. Native
  drafts remain authoritative when Send is tapped.
- Single-file actions sit beside the timestamp. File tiles are shorter; photos
  fill the card width at their original aspect ratio. Multiple attachments keep
  separate actions. Completed transfers no longer show stale upload progress.
- Hold an item for half a second, right-click, or use the keyboard context-menu
  key to open its actions beside it. Scrolling cancels the hold. Menus stay
  inside the safe bounds and support copy, Photos/Files saving, share, preview,
  Drive and deletion as appropriate. Delete uses the existing native confirmation
  sheet with the selected record/file, replacing the misplaced root popover.
- Settings and Recent Files remain unchanged. The earlier scroll, safe-area,
  account/storage and Share extension features are retained.

## Earlier 1.1.4 changes

- Jump-arrow visibility uses the measured distance from the bottom, independent
  of the auto-follow flag, with a two-point rounding tolerance.
- Pressing the arrow stops kinetic scrolling first: the conversation's scrolling
  layer is locked and flushed before the first animation frame. The jump owns
  the scroller until it finishes or fresh user input cancels it; original scroll
  styles are restored in either case. Pointer-down starts immediately, and
  keyboard/VoiceOver activation remains supported.
- An in-flight older page can no longer restore its old anchor over an explicit
  jump. The animation recalculates its real destination as content arrives.
- Settings and Recent Files remain unchanged.

## Earlier 1.1.3 changes

- One full-window website background now extends behind the status bar and
  home indicator. The native host no longer crops the web viewport at the safe
  area and exposes a separately positioned native aurora at its edges.
- Physical window insets position only the controls. The composer moves six
  points lower, retaining clearance from the home indicator. Its bottom inset
  becomes zero when the keyboard has already lifted the viewport.
- The conversation scroller has square clipping bounds and inset track ends,
  so iOS's overlay scrollbar is not sliced by a rounded scrolling viewport.
  Message cards keep their rounded corners. Settings/Recent Files are unchanged.

## Earlier 1.1.2 changes

Build 7 corrects the WebKit state-delivery call to use the SDK async API.

- The main screen now bundles the website's actual CSS, Comfortaa, brand assets,
  Lucide icons and text/link components, instead of recreating them in SwiftUI.
  It runs locally in WKWebView, backed by the existing native account, queue,
  Drive and preview services. It does not load the live site or expose OAuth
  tokens/filesystem paths to JavaScript. Settings and Recent Files are unchanged.
- Header has Search, Settings and Recent Files in website order, with no extra
  refresh/reset button or device-avatar column. Images precede filename rows;
  photo Save, file export, copy/share, long-press delete and retry remain native.
- The composer and focused expanding search use the website's markup/styles.
  The + menu opens alongside +. UIKit still owns keyboard/safe-area sizing.
- Six messages load initially. Older pages load only on an upward gesture or
  explicit request, preserving the visible row. The down arrow uses bounded,
  measured DOM positions and an uninterrupted 420 ms scroll animation; image
  layout cannot cancel the animation or scroll beyond the real content end.
- The sign-in card has no scroll view. The Google button uses a sharp, flat,
  four-color G with original-image rendering, without the broken SVG filters.
- The export script verifies the bundled UI before packaging the IPA. Node is
  not needed on the Mac: the production JS/CSS/assets are already in this ZIP.

## Earlier 1.1.1 changes

- Signed-out view now matches the website's sign-in card and uses the exact
  riilay icon, wordmark, and Google button asset. Search, Recent Files, Settings
  and composer are absent until signed in. The local demo is removed.
- The main screen uses the website's palette, three aurora colors, header sizing,
  glass surfaces and bubble gradients. Settings/Recent Files retain their native
  layout. Keyboard hosting removes duplicate safe-area reservation; the bottom
  backing color matches the app rather than a separate black/white band.
- Down-arrow navigation animates native scrolling (respects Reduce Motion).
  Search has one close button. Attachment actions are a menu anchored to +:
  Take Photo, Photo Library, Choose Files.
- Native file/photo selection has no app-imposed count cap. Sends and incoming
  shares split into compatible batches so existing website clients still read
  all records. All pending batches remain accessible for retry.
- Image Save writes the original downloaded file into Photos with add-only
  permission; Save to Files remains an alternate menu action. Camera access is
  requested only when the user takes a photo.
- Privacy/Terms render the bundled website HTML in a bottom-presented in-app
  viewer, with Done and no riilay return link. In-app policy copies identify
  the riilay team using the contact email, not the developer's full name.
  The public website policy pages are unchanged by this native-only update.
- Device name, theme, preview choice, and valid storage/cleanup edits save
  automatically. Permanent deletion still requires explicit acknowledgement.
- Drive links use universal-link-only app opening, with an actionable failure
  instead of silently opening Safari if the installed Drive app cannot handle it.
- The Share extension's supported-type activation predicate accepts mixed/large
  selections. Settings checks whether RiilayShare.appex actually survived signing
  and installation, separately from App Group / shared Keychain readiness.

## Download, build, and find the IPA

In the Mac VM's Terminal (while the Windows download server is running):

```bash
unzip -oq "$HOME/Downloads/Relay-iOS-Xcode.zip" -d "$HOME/Downloads"
bash "$HOME/Downloads/Relay-iOS/Prepare Xcode.command"
bash "$HOME/Downloads/Relay-iOS/Export Unsigned IPA.command"
open -R "$HOME/Downloads/Relay-iOS/output/riilay Build v25.ipa"
```

The export command runs the actual Foundation source checks, builds BOTH
native targets using Xcode's Release/iphoneos/arm64 compiler, verifies the
embedded Share extension, and creates the IPA. You do not need to press Build
separately in Xcode. No iOS simulator download is needed. If Xcode requests a
license or additional components, finish its first-launch setup and rerun.

The source ZIP is not an IPA. The IPA is created locally on the Mac, so there
is no separate IPA download until the build succeeds. Finder reveals it;
copy it to Windows with your VMware shared folder or another transfer method.
Do not type the IPA's path as a command: it is an installation archive.
Logs are saved in output/build.log and output/pagination.log.

Both export scripts name the finished file `riilay Build v25.ipa` automatically.
The number comes from the last component of the built app's release version:
`1.1.25` produces `v25`, and the next release `1.1.26` produces `v26`.
Rebuilding the same release replaces its existing IPA without advancing the number.
For future source releases, keep that final version component increasing with the
user's IPA release sequence, independently of Xcode's internal build number.

## Signing and Share to riilay

Two targets are included:

- Relay: dev.relay.transfer (display name riilay)
- RiilayShare: dev.relay.transfer.Share

Both request App Group group.dev.relay.transfer.shared. The shared Keychain
uses that same group; OAuth tokens never go in preferences, files, the source
ZIP, or the preview service. Apple's current capability table lists App Groups
and Keychain sharing for free Apple Developer accounts:
https://developer.apple.com/help/account/reference/supported-capabilities-ios/
https://developer.apple.com/documentation/xcode/configuring-app-groups
https://developer.apple.com/documentation/security/sharing-access-to-keychain-items-among-a-collection-of-apps

The unsigned export contains ad-hoc signatures to preserve the requested
entitlements for a signing tool. They are NOT Apple device-install signatures.
In Sideloadly keep dev.relay.transfer, keep the embedded extension, and use the
same Apple account as before. A signer must provision the same App Group for
both targets, not merely copy an entitlement into an otherwise invalid profile.
Sideloadly's provisioning of this new group has not been verified here.

After installing, open riilay and connect Google once. Settings ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ Share to
riilay reports whether shared storage and shared Keychain credentials are
available. In another app choose Share ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ More ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ riilay (enable it in Favorites
if desired). Share text, HTTP/HTTPS links, photos, videos, or any number of files. Large selections are split into v1-compatible batches of twenty with message text included once.
The sheet lets you edit text, saves original files durably, and tries to send
them directly. It reports Sent only after Drive commits the manifest. If iOS
interrupts the upload or the network fails, it reports Saved for retry; open
riilay to resume. It never uses unsupported tricks to launch the containing app.
Both app and extension lock each transfer so they cannot send it twice.

### Xcode signing route if the sideloading tool removes App Groups

1. Open Relay.xcodeproj. Xcode ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ Settings ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ Accounts: add your Apple account.
   This is separate from App Store/iCloud sign-in in the VM.
2. In BOTH targets' Signing & Capabilities select the SAME Personal Team and
   automatic signing. Verify App Groups includes group.dev.relay.transfer.shared.
   Do not change the main app's bundle ID or its Google callback scheme.
3. Your iPhone must be registered in the development provisioning profiles.
   Connect/pass the iPhone's USB connection to the VM and select it in Xcode
   once to register it. Enable iPhone Developer Mode when iOS requests it.
4. Use your ten-character Team ID:

```bash
DEVELOPMENT_TEAM=YOURTEAMID bash "$HOME/Downloads/Relay-iOS/Export Signed IPA.command"
```

The script builds with automatic provisioning and checks the actual app and
extension profiles and signatures for the App Group before creating
output/riilay Build v25.ipa. Install using Xcode's Devices and Simulators window,
or Apple device-management tools that preserve these signatures. Re-signing
through Sideloadly may change the profiles again.

If the default group identifier is already owned by another team, use a unique
one in BOTH targets' RIILAY_APP_GROUP build setting and App Groups capability,
then supply the same value to the command:

```bash
DEVELOPMENT_TEAM=YOURTEAMID RIILAY_APP_GROUP=group.dev.relay.transfer.shared.YOURTEAMID bash "$HOME/Downloads/Relay-iOS/Export Signed IPA.command"
```

The Info.plists and entitlements resolve that build setting together. Changing
App Groups moves future shares to a new shared container; finish queued shares
before doing so. Free provisioning still has Apple's expiry/device/capability
limits. Do not remove the existing installed app to update it.

## Validation status

Windows checks cover Swift grammar, project target/source membership, shared
entitlements and Info.plists, Bash syntax, all asset references, archive integrity,
and the served ZIP's checksum. This environment cannot compile UIKit or run
Xcode. The Mac build and real iPhone Google sign-in, keyboard, file providers,
Share extension provisioning/delivery, performance, and cross-device cleanup
must still be verified on your Mac/iPhone. The build scripts run the shipped
Foundation tests before compiling the full app and extension, and stop on error.
