# Build Relay on the Mac VM, install from Windows

This route builds Relay for a real iPhone in the macOS VM without signing in to iCloud or adding an Apple Account to macOS. Sideloadly on Windows signs the app with an Apple Account and installs it over USB. The Apple Account is still used for app signing; this does not sign macOS into iCloud.

## Build the unsigned IPA on the Mac VM

1. Copy the whole `mobile` folder to the Mac VM. Keep its directory structure intact.
2. Open Terminal in the VM and prepare the Xcode project:

   ```bash
   bash "$HOME/Downloads/Relay-iOS/Prepare Xcode.command"
   ```

   Use the actual path where you copied the folder if it is not `~/Downloads/Relay-iOS`.

3. After preparation succeeds, run:

   ```bash
   bash "$HOME/Downloads/Relay-iOS/Export Unsigned IPA.command"
   ```

4. The output is `mobile/unsigned-ipa/Relay-unsigned.ipa`. Copy it to Windows using a VMware shared folder, network share, or USB drive.

The build must target `iphoneos`, not an iOS Simulator. The export script uses the existing Relay Xcode workspace and embeds the JavaScript bundle in the Release app.

## Sign and install over USB on Windows

1. Install the current Sideloadly version from [sideloadly.io](https://sideloadly.io/). Follow its Windows driver instructions; its site says the web versions of iTunes and iCloud may be required if device detection fails.
2. Connect the iPhone directly to Windows with a data-capable cable, unlock it, and accept **Trust This Computer** if prompted.
3. Open Sideloadly, choose `Relay-unsigned.ipa`, select the connected iPhone, and enter the Apple Account you want to use for signing. Sideloadly will sign the app and install it.
4. If iOS asks you to trust the developer, use **Settings → General → VPN & Device Management**. If Developer Mode is requested, enable it under **Settings → Privacy & Security → Developer Mode** and restart when prompted.

Sideloadly is a third-party signing tool. Enter Apple Account credentials only if you are comfortable with its handling; use its two-factor prompt and never share a verification code with another person. A free personal signing certificate generally expires after seven days, so reinstall/refresh the app before it expires. Local app data should be preserved when updating the same app with the same bundle ID, but back up anything important.

This method does not enable iCloud entitlements inside Relay. Features such as CloudKit or iCloud Drive need the appropriate Apple Developer account, app identifiers, entitlements, and provisioning. Relay's current project notes also say Google login/Drive sync are not implemented yet.

## If the build fails

Run `Prepare Xcode.command` again and share the last error from Terminal. For Xcode's device support, use the Xcode version compatible with the iPhone's iOS version. If Sideloadly rejects the IPA, share its exact error and the iPhone's iOS version.
