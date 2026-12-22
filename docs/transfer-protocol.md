# Shared transfer format v1

The iPhone HTTPS web app uses a **Web application OAuth client from
the same Google Cloud project** as the Windows Desktop client, with the same
Google account. The UI can be hosted on Cloudflare Pages. Do not publish desktop
credentials or native refresh tokens in a browser app.

The normal private Drive folder `Relay` has
`appProperties: { "relayRoot": "1" }`. Attachments have `relayRole=attachment`,
`relayVersion=1`, and `relayTransfer=<message UUID>`. JSON manifests have
`relayRole=message` and `relayVersion=1`. App properties are private to the app;
reuse the project for cross-client discovery. No public sharing is created.

Both clients reuse the folder by its `relayRoot` marker, rather than by name.
An existing app-owned `Relay transfers` folder is renamed to `Relay` without
changing its ID, moving attachments, or recreating conversation records.

```json
{
  "version": 1,
  "id": "message UUID",
  "createdAt": "2026-10-11T18:00:00.000Z",
  "sender": {
    "deviceId": "persistent device UUID",
    "name": "My Windows laptop",
    "platform": "windows"
  },
  "target": "all",
  "text": "A note for my phone",
  "attachments": [
    { "id": "Drive file ID", "name": "photo.jpg", "size": 123456, "mimeType": "image/jpeg" }
  ]
}
```

`target` supports legacy `iphone` and `windows` records; new transfers always use `all`. Sender platform is `windows` or
`iphone`. Destination is routing intent, not a receipt or presence indicator.
Manifests are immutable in v1. List all pages of non-trashed matching manifests,
fetch and validate them, and sort by creation time. Render text as text, never HTML.

Persist the local outbox, reserve attachment/manifest IDs with `files.generateIds`,
and persist those IDs before upload. Upload attachments first, then commit the
manifest. On an uncertain response, inspect the reserved ID before retrying.
Probe interrupted resumable uploads for the server offset. Independent message
files allow concurrent sends without overwriting a global conversation index.
Incomplete uploads without manifests may remain if a send is never retried.

The browser client is implemented in `web/` with Google Identity Services,
foreground sync, IndexedDB drafts and outbox persistence, resumable upload retry,
a manifest, versioned service worker, Home Screen icons, and phone save/share menus.
It shares `desktop/contracts.mjs` validation and the same Drive queries and metadata.
It needs authorized HTTPS origins and a Web application OAuth client before live
use. The browser adapter in `src/browser.ts` remains an in-memory Windows UI preview.
See [web app setup and limits](web-app.md).

A receiving device fetches its saved transfers after it turns on and opens the
application. Background fetching, push notifications, and automatic Photos or
clipboard updates are separate future features, subject to iOS restrictions.
