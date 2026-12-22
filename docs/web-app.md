# Relay website and iPhone app

The web client is a standalone React PWA in `web/`. It reads and writes the same
v1 transfer records as the Windows app. Text, photos, files, search, photo previews, copy, download, file sharing, drafts, queued transfers,
and interrupted upload retry are implemented. Deployment and live Google/iPhone
validation require the setup below.

The same URL adapts to the viewport. At 1000px and wider it uses the Windows
layout: workspace rail, conversation sidebar, chat header, account settings, and a
device-details panel on wider laptops. Below 1000px it uses the compact phone
layout with touch-sized controls. Resizing keeps the current
conversation and draft. Sender identity follows the device, not the window
width, so a laptop resized to the phone layout still sends as Windows.

On desktop, Enter sends and Shift+Enter inserts a newline. On phone, Enter
inserts a newline and the send button sends; Ctrl/Cmd+Enter is also supported.
Right-click messages or files on desktop, or use the three-dot buttons on phone,
for copy, download, and share actions. Google refreshes do not interrupt typing. All new transfers use the shared all-devices
conversation. The plus button opens the system file/photo picker directly. Sending
returns to the latest message; loaded images and layout changes keep it in view.
Reading older messages pauses automatic following until you send or scroll down.

## Preview and build

```powershell
npm run dev:web
# Open http://localhost:5174
npm run build:web
npm run test:web
```

The local demo persists in IndexedDB and stays separate from Google accounts.
The desktop build still uses `dist/`; the web build uses `web-dist/`. No desktop
credential JSON, client secret, native token store, or Electron code is copied
into the web build. `desktop/contracts.mjs` is a small, browser-safe protocol
validator shared by both clients.

## Hosting and Google setup

The production site is https://dawn-feather-b084.ethan-831.workers.dev/.
It uses Cloudflare Worker static assets plus the private session endpoints in
`worker/`. After building, publish with the authorized Wrangler account:

```powershell
npm run build:web
npx wrangler deploy
```

`wrangler.jsonc` contains only public configuration. The Google Web client secret
and the session encryption key are encrypted Cloudflare secrets, imported with
`tools/configure-web-session.mjs` from the downloaded Web client JSON. Do not
re-import the encryption key during ordinary deployments; changing it signs out
existing sessions. The static ZIP produced by `tools/package-web.mjs` contains
only the website and icons; uploading that ZIP alone does not deploy the session
backend. Browser files still travel directly to and from the user's Google Drive.

In the same Google project as Windows, keep a **Web application** client for the
website and a **Desktop app** client for Windows. The production Web client uses:

- Authorized JavaScript origin: `https://dawn-feather-b084.ethan-831.workers.dev`
- Authorized redirect URI: `https://dawn-feather-b084.ethan-831.workers.dev/api/auth/callback`

Keep `http://localhost` and `http://localhost:5174` as JavaScript origins for the
local preview. The app supplies its public Web Client ID automatically and has
no configuration field in the normal UI. Ordinary browsers use Google's GIS
popup token flow. Installed iPhone Home Screen apps use the backend redirect
with PKCE and state to avoid popup problems. Existing backend sessions restore
quietly before any account cache is loaded. Token-only sessions may need a
user-triggered reconnect after token expiry or reopening; this flow cannot
guarantee automatic renewal. Users sign in to their own accounts and grant the Drive file scope.
Keep the intended account listed as a test user while the Google project is in
Testing. No secret is included in the website or EXE.

Signed-out users see a centered Google sign-in card over fake, inert placeholders.
The real chat is mounted only after authorization is valid. Privacy and Terms
are at `/privacy.html` and `/terms.html`. Appearance (System, Light, Dark) is in
Settings. Signing out removes this browser's account caches and drafts, while
leaving Drive files intact. `npm run test:web` covers this production flow in
Chromium; set `RELAY_WEB_BROWSER=webkit` for WebKit. The older
`tools/smoke-web.mjs` captures the superseded developer-setup/demo workflow.

Settings contains Appearance, Account, and Storage. Account photos come from
Google's standard `profile` claim; no Gmail scope is requested. The storage cap
is saved as `relayStorageLimitBytes` on the existing Relay folder's private app
properties. Web clients check fresh folder usage plus remaining attachment and
manifest bytes before uploading. Zero or a missing property means no cap.
This is a Relay website upload cap, not a Google Drive folder quota; native
clients and other Drive applications do not yet enforce it. Concurrent uploads
from separate devices may still race. Lowering the cap never deletes files.

Recent files appears below the desktop left navigation, with a separate Files
button in narrow windows; it is not in Settings. Refresh runs automatically. Send, sign-out, storage-limit
changes, and retries wait for an active refresh instead of being disabled by it.
Sent messages show a cloud-check beside the timestamp, while failures and
pending uploads keep their detailed status.

An `org_internal` Google error requires changing Google Auth Platform → Audience
to External in the same Relay project. While External is in Testing, the account
must also be a test user. Frontend or Cloudflare code cannot bypass Google's
organization-only restriction.

The service worker caches only the shell, versioned code, and icons. It does not
cache authenticated API responses or tokens. Each build changes the cache version;
close all existing Relay windows and reopen to activate the latest shell.

## Install and transfer

Open the hosted HTTPS link in **Safari on your iPhone**, use Safari's **Share**
menu, then **Add to Home Screen**. Leave **Open as Web App** enabled if offered.
Open Relay's icon and connect Google. Safari
and the Home Screen app can have separate cookie/storage contexts, so sign in once
from the installed Home Screen app itself. Production supplies its client ID.

All new transfers go to the single all-devices conversation. Send from Windows, then connect/refresh on the phone; send from the phone,
then refresh on Windows. Both apps check every 5 seconds while active, slowing
to 30 seconds after a minute idle or when unfocused. Windows checks every 60
seconds while minimized. The web app pauses while hidden and checks immediately
when you return. Google sync creates a private `Relay` folder; an older app-owned
`Relay transfers` folder is renamed in place so its existing transfers stay together.

Tap the **three dots beside a file** for Copy image, Download file, and Save / share.
The share action prepares the file before enabling the button to preserve iPhone
user-gesture requirements. The iPhone share sheet offers system actions such as
Save Image or Save to Files for supported files. Download starts a browser download;
it does not automatically put a photo in Photos. Browser support controls which
copy/share actions are available. HEIC and unsupported preview formats remain
downloadable/shareable. Large Windows attachments can be opened directly in Drive.

## Sessions, offline use, and storage

The hosted Worker keeps sign-in in a Secure, HttpOnly, same-site cookie, encrypted
with AES-GCM using its private Cloudflare key. The cookie contains that device's
Google refresh token and account identity, expires after 30 days, and is checked
against Google on refresh. JavaScript receives only a short-lived access token in
memory. A visitor without this cookie is signed out; no account is hard-coded on
the server. Sign-out clears the cookie on this browser/device.

Google can expire or revoke refresh tokens sooner. An External project in Testing
with Drive scopes generally issues refresh tokens that expire after seven days.
The app reports an expired session and asks for sign-in again. This is distinct
from ordinary access-token expiry, which the hosted backend refreshes automatically.

Per-account history, drafts, and pending uploads are stored in IndexedDB and stay
separate from the demo and other accounts. Those browser records are not application
encrypted. Signing out hides the account without deleting Drive files or pending
uploads; reconnecting the same account restores them.

An offline send is **queued on this device**, clearly labeled as not in Drive yet.
After Google reconnects, queued sends upload; failed sends require Retry. Upload IDs
are reserved and persisted before uploading. Attachments finish before their JSON
manifest is committed. Resumable sessions and pending blobs survive reopening.
Cross-tab Web Locks coordinate writes in browsers that support them; use one active
Relay tab on older browsers without Web Locks.

The web client allows 20 attachments, 100 MB per attachment, 250 MB per transfer,
and 32,000 text characters. Preview/copy-image is limited to 20 MB and image copy
to 40 million decoded pixels. Browser downloads/share preparation are limited to
100 MB; **Open in Google Drive** handles larger received files. Website storage
quotas can be lower; failed saves keep the draft. Safari may eventually evict site
storage. Clearing website data removes local drafts, demo files, and pending uploads;
it does not remove successfully committed Drive transfers.

The phone can be off when Windows sends: Drive holds those committed files.
The web app fetches when reopened and connected. Background uploading, push
notifications, iOS share-target reception, and automatic Photos/clipboard updates
are not implemented. Hosted sign-in uses a full-page Google redirect. Physical iPhone keyboard, status-bar,
and system share-sheet behavior still need device validation.

Sources: [Google server OAuth and refresh tokens](https://developers.google.com/identity/protocols/oauth2/web-server),
[Google web client/origin setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid),
[Apple Home Screen setup](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios),
[Drive upload protocol](https://developers.google.com/workspace/drive/api/guides/manage-uploads),
[Cloudflare Worker static assets](https://developers.cloudflare.com/workers/static-assets/get-started/).

## Relay folder storage

The line under the chat header shows decimal GB used by accessible, non-trashed
files directly in the private Relay folder, including transfer manifests and
attachments. The app creates a flat folder. Storage metadata refreshes every
30 seconds during sync and after uploads, with a cached value when disconnected.
It does not show the rest of the account's Drive usage or request broader scopes.

Both clients use the white conversation theme in `src/theme.css`. iPhone uses the
default light status bar and safe-area padding above the header. Installed Apple apps with a nonzero top safe inset use large viewport height when the keyboard
is closed; fresh installs reporting zero top inset use dynamic viewport height because iOS reserves the status area outside the page. Safari tabs also use dynamic viewport height. This addresses the measured
iOS discrepancy between screen/large viewport height and inner/dynamic height. Visual viewport height and pan
are used only while typing; stale offsets and heights are ignored after dismissal. Fully close and reopen Relay
to pick up shell updates; system rendering needs checking on a physical iPhone.
The phone header is a real, opaque fixed element touching the viewport's top
edge, including the existing safe-area background. The chat reserves its 56px
control row so buttons, storage and composer keep their confirmed positions.
This replaces an ineffective 1px strip: WebKit's fixed-container colour sampler
ignores backgrounds on boxes with dimensions of 10px or less. The iOS system
blur persisted on the physical phone even with this header. An extra 24px
clearance was rejected because it moved the bar below Discord's position; that
clearance is removed. The shell and header stay anchored at top 0 during keyboard
animation, rather than applying transient visualViewport.offsetTop to the whole
interface. Visual viewport height plus offset determines the available bottom,
capped by the closed screen height. Ethan confirmed that removing and re-adding the Home Screen app cleared the blur. The fresh installation reports a zero top inset with 812px usable height on an 874px screen; using full large viewport height there put the composer 62px below its intended position. Relay now selects its closed viewport from the reported inset instead of assuming every install draws behind the status bar. Bottom padding is unchanged. Text uses a
smaller 14px size; mobile input remains 16px to avoid iOS focus zoom.


The down-arrow beside search appears whenever the conversation is more than
8px above its bottom. It returns to the latest messages and hides immediately.
The shared scroll hook updates its visibility on manual scrolling, content
resizing and sending, for both Electron and responsive web layouts.

Tapping the arrow also disables the scrolling layer for one rendered frame,
forces an instant jump and restores the original inline styles before a final
bottom alignment. This is separate from ordinary automatic following, so image
loading and sending do not repeatedly recreate the scrolling layer. It is meant
to cancel touch deceleration and pending smooth scrolling; physical iPhone
momentum behavior still needs a device check.

The web composer requests the normal text keyboard with a Send action key,
sentence capitalization, autocorrection and spelling suggestions. Enter sends
on phone and desktop; Shift+Enter adds a newline, and Ctrl/Cmd+Enter still sends.
IME composition is excluded from Enter handling. Keyboard appearance is an iOS
hint and does not remove Safari's form-navigation accessory toolbar.
