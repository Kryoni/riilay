# riilay sidebar update — October 14, 2026

- Recent files moved below Search/Settings in the desktop left sidebar, with an independently scrolling list. It is absent from web Settings and the desktop right column.
- Narrow website windows have a Recent files button opening a dedicated file dialog, preserving file access when the sidebar is hidden.
- Top-left branding uses the supplied transparent mark and tight-cropped wordmark PNGs, with separate light/dark assets. The sign-in wordmark is horizontally centered without the previous SVG padding/baseline offset.
- Shared web/Windows source uses the same brand components. Windows update version is 0.1.6. Account profiles, browser databases, Drive folder IDs and permissions are unchanged.
- Published and verified on the existing Cloudflare site; Windows 0.1.6 installed with updated shortcuts. The portable Windows download is `release/riilay-0.1.6-Windows.exe`.
- Chromium tests cover sidebar placement, absence from Settings, mobile file actions and wordmark centering. Desktop tests cover recent-file actions, downloads and encrypted history restoration. WebKit checks exercise the same website flow.
