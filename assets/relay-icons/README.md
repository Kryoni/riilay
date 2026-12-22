# Relay app icons

Brand: orange gradient rounded square (`#e0845f` to `#b9532f`) with a white two-arrow mark and a soft glass highlight.
The mark is the same arrows icon used in the app's top bar. Everything was generated from one design, so all sizes match.

## What is in the box

| Folder / file | What it is | Used for |
|---|---|---|
| `web/favicon.ico`, `favicon.svg`, `favicon-16/32/48.png` | Browser tab icons | Website and web app |
| `web/apple-touch-icon.png` (180) plus 120, 152, 167 | Full-bleed square, **no transparency** (iOS rounds the corners itself) | iPhone and iPad "Add to Home Screen" |
| `web/icon-192.png`, `icon-512.png` | Rounded icons | PWA manifest, purpose `any` |
| `web/icon-maskable-192.png`, `icon-maskable-512.png` | Full-bleed with the mark kept inside the safe zone | PWA manifest, purpose `maskable` (Android) |
| `web/manifest.webmanifest` | Ready-made web app manifest (name, colors, icons) | PWA install |
| `web/head-snippet.html` | The `<link>` and `<meta>` tags to paste in `<head>` | Website and web app |
| `desktop/icon.icns` | macOS app icon (all sizes 16 to 1024, macOS-style padding and shadow) | Mac app |
| `desktop/icon.ico` | Windows app icon (16, 24, 32, 48, 64, 128, 256) | Windows app |
| `desktop/icon.png` (1024), `32x32.png`, `128x128.png`, `128x128@2x.png`, `windows-256.png` | PNG set with Tauri's expected names | Linux, Tauri, Electron fallback |
| `tray/trayTemplate.png` and `@2x` | macOS menu bar icon: black with transparency (a "template image", macOS recolors it for light and dark) | Mac menu bar |
| `tray/tray-white-*`, `tray-black-*`, `tray-color-*` | Windows and Linux system tray icons at 16 and 32 px | Windows tray |
| `source/relay-icon.svg` | Vector master of the app icon | Regenerating or resizing |
| `source/relay-mark-mono.svg` | Just the arrows, `currentColor` | In-app logo, buttons |
| `source/relay-icon-1024-*.png` | 1024 px masters: rounded, full-bleed (App Store style) and macOS style | Store listings, design |

## How to use them

**Website / PWA (the iPhone Home Screen web app):**
1. Copy everything in `web/` to the root of the site.
2. Paste `head-snippet.html` into the `<head>`.
3. iPhone only reads the icon when the app is added to the Home Screen. After changing the icon, delete the old Home Screen app and add it again.

**Electron (electron-builder):** copy `desktop/icon.icns`, `desktop/icon.ico` and `desktop/icon.png` into the `build/` folder. They are picked up automatically. Use `tray/` files for the `Tray` icon (`nativeImage` finds `trayTemplate@2x.png` by itself when you load `trayTemplate.png`).

**Tauri:** copy the whole `desktop/` folder into `src-tauri/icons/`. Names already match what `tauri.conf.json` expects (`32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.icns`, `icon.ico`).

## Rules to keep
- Do not put the iOS icon on a transparent background and do not add your own rounded corners to it.
- The macOS icon already contains its transparent margin and shadow. Do not shrink it again.
- Do not recolor the icon or change the arrows. If a different size is needed, scale `source/relay-icon.svg`.
