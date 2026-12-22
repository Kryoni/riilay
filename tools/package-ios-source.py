"""Ship only the iPhone source/config and Mac preparation scripts."""
from pathlib import Path
import sys
import zipfile
import runpy

# The native SwiftUI package supersedes the earlier Expo-only local preview.
native_packager = Path(__file__).with_name("package-native-ios.py")
if native_packager.is_file():
    runpy.run_path(str(native_packager), run_name="__main__")
    raise SystemExit(0)

root = Path(__file__).resolve().parent.parent
mobile = root / 'mobile'
files = [mobile / name for name in (
    'package.json', 'package-lock.json', 'app.json', 'tsconfig.json',
    'eslint.config.js', 'LICENSE', '.gitignore', 'XCODE-START-HERE.md',
    'Prepare Xcode.command', 'Build iPhone.command',
)]
for name in ('src', 'assets', 'plugins', 'scripts', 'vendor'):
    files.extend(item for item in (mobile / name).rglob('*') if item.is_file())
destination = root / 'release' / 'Relay-iOS-Xcode.zip'
destination.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(destination, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for item in sorted(files):
        relative = item.relative_to(mobile).as_posix()
        if any(part.startswith('.') and part not in ('.gitignore',) for part in item.relative_to(mobile).parts):
            raise ValueError(f'Unexpected hidden file: {relative}')
        if item.suffix in ('.p12', '.p8', '.mobileprovision', '.bin') or 'client_secret' in relative:
            raise ValueError(f'Private data must not be included: {relative}')
        entry = zipfile.ZipInfo('Relay-iOS/' + relative)
        entry.create_system = 3
        entry.external_attr = (0o100755 if item.suffix == '.command' else 0o100644) << 16
        entry.compress_type = zipfile.ZIP_DEFLATED
        data = item.read_bytes()
        if item.suffix in ('.command', '.cjs', '.md'):
            data = data.replace(b'\r\n', b'\n')
        archive.writestr(entry, data)
with zipfile.ZipFile(destination) as archive:
    assert archive.testzip() is None
    assert 'Relay-iOS/Prepare Xcode.command' in archive.namelist()
    assert not any('/node_modules/' in item or '/.expo/' in item or '/ios/' in item for item in archive.namelist())
    print(f'Verified {len(archive.namelist())} source/config files; no accounts, signing assets, generated projects or dependencies bundled.')
print(f'{destination} ({destination.stat().st_size / 1024**2:.1f} MB)')
