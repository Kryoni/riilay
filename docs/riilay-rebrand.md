# riilay rebrand — October 14, 2026

The website, Windows/Mac packaging, native iPhone source and Expo preview now use the supplied riilay assets and display name. Google OAuth Branding was saved with app name `riilay` and the supplied 120px icon. The current Cloudflare address, OAuth project/client IDs, scopes, support-account eligibility, test users and Testing status remain the same.

## Compatibility

- Windows keeps `%APPDATA%\Relay` for its encrypted account data and uses the previous `Programs\Relay` installation root with versioned builds. Display names, executable and shortcuts use riilay. The application/bundle identifier `dev.relay.transfer` remains stable.
- Existing Drive folders named `Relay` or `Relay transfers` are renamed to `riilay` in place when the updated web/desktop client next accesses them. The folder ID, contents and private appProperties markers remain the same. Internal `relayRoot`, message schemas, browser IndexedDB names, native cache locations and IPC headers are compatibility identifiers, not the displayed brand.
- Browser manifest ID and start URL remain stable, avoiding a second PWA identity. Favicons, touch icons, maskable icons, social artwork, gate and header wordmarks use the supplied assets. Official Google sign-in artwork is unchanged.

## Deliverables

- Live site: https://dawn-feather-b084.ethan-831.workers.dev/
- Windows update: `release/riilay-0.1.5-Windows.exe`; installed version uses `riilay.exe` directly for faster startup.
- Intel Mac bundle: `release/riilay-0.1.5-macOS-Intel.zip` with the supplied multi-resolution ICNS.
- Native iPhone source: `release/riilay-iOS-Xcode.zip`. Internal Xcode target/source names remain Relay for project compatibility; app display names and icons are riilay. It must be rebuilt/installed in Xcode on a Mac; no new iPhone binary was compiled on Windows.

Close and reopen the Windows app to use the new installed build. iPhone Home Screen icons can retain their previous appearance until the web app is removed and added again. Preserve/finish any pending local drafts before removing installed site data.

## Validation

47 unit tests pass, including both legacy Drive-folder names, reserved-ID retry and authorization protections. Chromium/WebKit UI checks cover the sign-in gate, new static homepage, themes, transfer rendering and logout. Desktop tests verify encrypted history after restart and early window startup. Mobile preview typecheck and lint passed. Native SwiftUI source needs Xcode compilation; the Mac archive structure, binary architecture, metadata, icon, symlinks and permissions were verified during packaging, but was not launched on a Mac here.
