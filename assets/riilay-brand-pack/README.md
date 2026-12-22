# Riilay brand pack

**The mark:** two lowercase "i"s side by side with a small zigzag (a signal pulse) running between their dots. It means "something travels between your devices".
All strokes have **round ends**, so the bases of the i's and every letter in the wordmark are rounded. The wordmark `riilay` is drawn as paths (not a font), so it looks the same everywhere.
**Colors:** orange `#c15f3c` (light backgrounds) / `#e8896a` (dark backgrounds), icon gradient `#e0845f` to `#b9532f`, ink `#141413`, warm white `#f7f5f0`.

## Folders

| Folder | Contents |
|---|---|
| `icons/web/` | Favicons (`.ico`, `.svg`, 16/32/48 png), iPhone Home Screen icons (`apple-touch-icon*.png`, full-bleed, no transparency), PWA icons (192, 512, plus maskable versions), `manifest.webmanifest`, and `head-snippet.html` to paste into `<head>` |
| `icons/desktop/` | `icon.icns` (Mac, 16 to 1024), `icon.ico` (Windows, 16 to 256), `icon.png` (1024) and the Tauri-style PNG set (`32x32.png`, `128x128.png`, `128x128@2x.png`) |
| `icons/tray/` | Mac menu bar template icon (`trayTemplate.png` and `@2x`, black plus transparency) and Windows or Linux tray icons in white, black and color |
| `icons/source/` | `riilay-icon.svg` (vector master) and 1024 px masters: rounded, full-bleed (App Store style) and macOS style |
| `logos/` | `riilay-wordmark-*` = the word only. `riilay-logo-*` = the word with the **two i's joined by the zigzag**. `riilay-mark-*` = just the two i's and zigzag. Each in SVG and PNG. |
| `banners/` | `riilay-banner-orange-1500x500.png` and `2560x640`, `riilay-banner-light-1500x500.png`, `riilay-social-share-1200x630.png` (link previews) |

## Which logo file to use
| On | Use |
|---|---|
| Light or white background | `riilay-logo-dark` (black letters, orange zigzag) or `riilay-logo-orange` |
| Dark background | `riilay-logo-light` (white letters, soft orange zigzag) |
| Orange background | `riilay-logo-white` |
| Word only, no zigzag | `riilay-wordmark-dark`, `-white` or `-orange` |
| Small square spaces (avatar, favicon) | the app icon, or `riilay-mark-*` |

## How to use the icons
- **Website / iPhone Home Screen web app:** copy everything in `icons/web/` to the site root and paste `head-snippet.html` into `<head>`. The social-share image from `banners/` goes at the site root too. iPhone only reads the icon when the app is added to the Home Screen, so delete the old Home Screen app and add it again after changing the icon.
- **Electron:** copy `icon.icns`, `icon.ico` and `icon.png` from `icons/desktop/` into `build/`.
- **Tauri:** copy the whole `icons/desktop/` folder into `src-tauri/icons/`.
- **Menu bar / tray:** `trayTemplate.png` (Mac), `tray-white-*` or `tray-black-*` (Windows and Linux).

## Rules
- The word is always lowercase `riilay` in the logo. In running text write **Riilay**.
- Do not retype the wordmark in a font. Use the files.
- Do not recolor the app icon, and do not add your own rounded corners to the iPhone icon (iOS rounds it itself).
- The Mac icon already includes its transparent margin and shadow. Do not shrink it again.
- Keep clear space around the logo equal to the height of the letter "i" stem.
