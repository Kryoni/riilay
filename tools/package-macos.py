"""Rebrand an official Electron ZIP without losing Mac links/permissions."""
import copy
from pathlib import Path
import plistlib
import stat
import struct
import sys
import zipfile

runtime, asar, icon, destination, version, integrity = sys.argv[1:]
prefix = 'riilay-macOS-Intel/'
application = prefix + 'riilay.app/'

prepare = '''#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
app='./riilay.app'
if [[ ! -d "$app" ]]; then
  if [[ -d /Applications/riilay.app ]]; then
    app='/Applications/riilay.app'
  elif [[ -d "$HOME/Applications/riilay.app" ]]; then
    app="$HOME/Applications/riilay.app"
  else
    printf 'riilay.app was not found beside this script or in Applications.\\n' >&2
    exit 1
  fi
fi
bundle_id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Contents/Info.plist")
if [[ "$bundle_id" != dev.relay.transfer ]]; then
  printf 'This is not the expected riilay bundle. Stopping.\\n' >&2
  exit 1
fi
printf 'Preparing this personal riilay build on your Mac…\\n'
# Local ad-hoc signing: no Apple account, paid certificate, or security-setting changes.
/usr/bin/codesign --force --deep --sign - --preserve-metadata=entitlements "$app"
/usr/bin/codesign --verify --deep --strict "$app"
printf 'Prepared. Opening riilay. You can move riilay.app into Applications.\\n'
/usr/bin/open "$app"
'''
readme = '''riilay for macOS — personal Intel test build

1. Extract this ZIP inside macOS (not on Windows: Mac framework links matter).
2. Run Prepare riilay.command once to apply a local ad-hoc signature and open riilay.
   If Terminal is easier, open Terminal, type bash followed by a space, drag
   Prepare riilay.command into Terminal, and press Return.
3. Move riilay.app into Applications. Open riilay.app normally after preparation.
4. Settings → Import Google configuration: choose the same Google Desktop app
   OAuth JSON used by Windows riilay. The website's Web OAuth JSON is different.
5. Continue with Google and use the same Google account as your phone/Windows.
   Files use the existing riilay Drive folder. Use a file's Download button/menu
   and choose where to save it on your Mac.

No Xcode or paid developer membership is needed for this Mac test app, and it
does not have the free iPhone signing seven-day expiry. Google credentials and
session data are imported/stored on your Mac; none are bundled in this ZIP.

This is the Electron desktop client, with native Mac menus, window controls,
file dialogs, clipboard and Keychain-backed storage. It is not the iPhone app.
It is locally signed for personal testing, not Developer ID signed/notarized.
If macOS blocks launching it, review the app in System Settings → Privacy &
Security and use Open Anyway for this app. Do not disable Gatekeeper globally.
Mac runtime and Google login still need to be checked on your VM.

Compatibility: v1 records retain the legacy desktop 'windows' platform and add
optional Mac metadata so older clients still receive files. Older phone/Windows
builds may show a Windows badge beside the sender named 'My Mac'.
'''

def add(out, name, data, mode=0o100644):
    info = zipfile.ZipInfo(prefix + name)
    info.create_system = 3
    info.external_attr = mode << 16
    info.compress_type = zipfile.ZIP_DEFLATED
    out.writestr(info, data)

with zipfile.ZipFile(runtime) as original, zipfile.ZipFile(destination, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as out:
    for entry in original.infolist():
        if not entry.filename.startswith('Electron.app/'):
            # Retain the runtime's open-source license notices.
            if entry.filename in ('LICENSE', 'LICENSES.chromium.html'):
                add(out, entry.filename, original.read(entry))
            continue
        if '/_CodeSignature/' in entry.filename or entry.filename.endswith('/_CodeSignature/'):
            continue
        if entry.filename in ('Electron.app/Contents/Resources/default_app.asar', 'Electron.app/Contents/Resources/electron.icns'):
            continue
        data = original.read(entry)
        renamed = entry.filename.replace('Electron.app/', 'riilay.app/', 1)
        if entry.filename == 'Electron.app/Contents/MacOS/Electron':
            renamed = 'riilay.app/Contents/MacOS/riilay'
        if entry.filename.endswith('/Contents/Info.plist'):
            plist = plistlib.loads(data)
            if entry.filename == 'Electron.app/Contents/Info.plist':
                plist.update(CFBundleName='riilay', CFBundleDisplayName='riilay',
                             CFBundleIdentifier='dev.relay.transfer', CFBundleExecutable='riilay',
                             CFBundleIconFile='relay.icns', CFBundleShortVersionString=version,
                             CFBundleVersion=version, LSApplicationCategoryType='public.app-category.utilities')
                plist['ElectronAsarIntegrity'] = {'Resources/app.asar': {'algorithm': 'SHA256', 'hash': integrity}}
                for key in list(plist):
                    if key.endswith('UsageDescription'):
                        del plist[key]  # riilay requests none of these device permissions.
            else:
                plist['CFBundleName'] = plist.get('CFBundleName', '').replace('Electron', 'riilay')
                plist['CFBundleDisplayName'] = plist.get('CFBundleDisplayName', plist['CFBundleName']).replace('Electron', 'riilay')
                plist['CFBundleIdentifier'] = plist.get('CFBundleIdentifier', '').replace('com.github.Electron', 'dev.relay.transfer')
            data = plistlib.dumps(plist, sort_keys=False)
        info = copy.copy(entry)
        info.filename = prefix + renamed
        info.compress_type = zipfile.ZIP_DEFLATED
        out.writestr(info, data)
    add(out, 'riilay.app/Contents/Resources/app.asar', Path(asar).read_bytes())
    icon_data = Path(icon).read_bytes()
    if icon_data[:4] != b'icns' or struct.unpack('>I', icon_data[4:8])[0] != len(icon_data):
        raise ValueError('Expected the supplied valid macOS ICNS icon.')
    add(out, 'riilay.app/Contents/Resources/relay.icns', icon_data)
    add(out, 'Prepare riilay.command', prepare.encode('utf-8'), 0o100755)
    add(out, 'README.txt', readme.encode('utf-8'))

with zipfile.ZipFile(destination) as archive:
    assert archive.testzip() is None, 'Corrupt ZIP entry'
    main = archive.getinfo(application + 'Contents/MacOS/riilay')
    assert main.external_attr >> 16 & 0o111, 'Main binary is not executable'
    magic, cpu = struct.unpack('<II', archive.read(main)[:8])
    assert (magic, cpu) == (0xFEEDFACF, 0x01000007), 'Expected an Intel x64 Mach-O executable'
    links = [item for item in archive.infolist() if stat.S_ISLNK(item.external_attr >> 16)]
    assert links, 'Framework symlinks missing'
    for item in links:
        target = archive.read(item).decode()
        assert not target.startswith('/') and '..' not in target.split('/'), 'Unexpected framework link'
    plist = plistlib.loads(archive.read(application + 'Contents/Info.plist'))
    assert plist['CFBundleIdentifier'] == 'dev.relay.transfer'
    assert plist['ElectronAsarIntegrity']['Resources/app.asar']['hash'] == integrity
    print(f'Verified Intel executable, app metadata, {len(links)} symlinks, permissions and every ZIP entry.')
print(f'Archive: {Path(destination).stat().st_size / 1024**2:.1f} MB')
