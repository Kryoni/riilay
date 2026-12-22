# Relay native iPhone preview

`mobile/` is an Expo SDK 57 / React Native application. Its chat, keyboard,
message list, photo picker, Files picker, and share sheet use native controls,
not a WebView. It does not change the deployed website or Windows client.

For a standalone build using the local Mac VM, use the source package
`release/Relay-iOS-Xcode.zip` and [Xcode setup](../mobile/XCODE-START-HERE.md).
The preparation script generates the native workspace using Expo CNG and
configures Run to use Release. This first standalone build still stores only
local test messages; Google authentication and Drive sync remain pending.

## Open in Expo Go

1. Install the free [Expo Go app](https://apps.apple.com/us/app/expo-go/id982107779).
2. Sign in to a free Expo account in Expo Go.
3. On the laptop, open a terminal in `mobile/`, run `npx expo login --browser`,
   and sign in to the **same account**. Do not paste passwords or tokens into chat.
4. Run `npm start`. Keep the laptop and iPhone on the same Wi-Fi network.
5. Scan the terminal's QR code using the iPhone camera and open it in Expo Go.
   The development server must remain running for this preview.

The source can be edited and served from Windows. This is a development preview
inside Expo Go, not a separately installed Relay IPA. No paid Apple membership,
cloud build, App Store submission, or EAS Update publication is performed.

## Implemented

- White Discord-inspired conversation layout, one feed, no channels or targets.
- Native multiline text input, standard text keyboard, Send return key.
- Safe-area and keyboard layout using native measurements, no browser viewport hacks.
- Local messages, draft, and attachments persist in the app's Expo Go storage.
- Photo and Files pickers, attachment removal, image previews, file sharing/save.
- Text copy, filename copy, message/file search, day separators.
- Automatic scroll on send; header down arrow jumps to latest and cancels scrolling.
- Local attachment usage is labeled as phone storage, never as Drive usage.

The preview limits attachments to 20 per message and 100 MB per file. Native
attachment copies use a private preview directory. Relative filenames survive
changes to the app's absolute container path. Failed persistence leaves the
in-memory preview intact with a Retry banner. Removing Expo Go may remove this data.

## Not in this preview

Google sign-in, live Drive sync, Windows delivery, incoming Share → Relay,
background transfers, and push notifications are not implemented. It does not
reuse or expose the website's session cookie, Google secret, or saved credentials.

Expo Go cannot customize the app scheme required for normal OAuth redirects.
For live Google sign-in, create a development/standalone build and an appropriate
native OAuth client in the existing Relay Google project. Reuse the Drive folder
and [transfer protocol](transfer-protocol.md); keep local URI/filename fields out
of the cloud manifest. Clarify Drive's app-content backup restriction before
broader distribution, as discussed with the user.

Sources: [Expo authentication limits](https://docs.expo.dev/guides/authentication/),
[device preview setup](https://docs.expo.dev/get-started/start-developing/),
[Drive API terms](https://developers.google.com/workspace/drive/api/terms).

## Checks

```powershell
cd mobile
npm run check
npx expo install --check
npx expo export --platform ios --no-bytecode --output-dir preview-dist
```

Bundling verifies the JavaScript/assets, not the native keyboard's behavior.
On October 12, 2026, typecheck and lint passed, Expo dependency compatibility
passed, Expo Doctor passed all 21 checks, and the iOS JavaScript/assets export
completed. Browser smoke checks verified local Send, composer clearing,
message restoration after reload, search with no matches, and preview settings.
The Expo Go iOS manifest responded over the laptop's Wi-Fi address with SDK 57
and the authorized Expo username. The LAN preview server runs on port 8081;
its address can change when the laptop changes networks.

On the physical phone, check keyboard opening/closing, message Send, attachment
cancel/removal, search, scrolling during a fling, and restoration after restart.
