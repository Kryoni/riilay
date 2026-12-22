"""Generate a deterministic, dependency-free Xcode project and source ZIP."""
from pathlib import Path
import hashlib
import json
import plistlib
import re
import zipfile

root = Path(__file__).resolve().parent.parent
source = root / 'ios-native'
app = source / 'Relay'
project = source / 'Relay.xcodeproj'
project.mkdir(exist_ok=True)
extension = source / 'RiilayShare'
extension.mkdir(exist_ok=True)
app_group_identifier = 'group.dev.relay.transfer.shared'

def identifier(name):
    return hashlib.sha256(('relay-native:' + name).encode()).hexdigest()[:24].upper()

def quote(value):
    return json.dumps(value, ensure_ascii=False)

objects = []
def obj(name, content):
    kind = re.search(r'isa = (\w+);', content).group(1)
    objects.append((kind, f'\t\t{identifier(name)} = {{ {content} }};'))
    return identifier(name)

swift_files = sorted(app.glob('*.swift'))
source_ids = []
group_ids = []
for file in swift_files:
    ref = obj('ref:' + file.name, f'isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = {quote(file.name)}; sourceTree = "<group>";')
    build = obj('build:' + file.name, f'isa = PBXBuildFile; fileRef = {ref};')
    source_ids.append(build)
    group_ids.append(ref)
resource_ids = []
for name, kind in [('Assets.xcassets', 'folder.assetcatalog'), ('Fonts', 'folder'), ('Legal', 'folder'), ('WebUI', 'folder')]:
    ref = obj('ref:' + name, f'isa = PBXFileReference; lastKnownFileType = {kind}; path = {quote(name)}; sourceTree = "<group>";')
    resource_ids.append(obj('build:' + name, f'isa = PBXBuildFile; fileRef = {ref};'))
    group_ids.append(ref)
group_ids.append(obj('ref:Info.plist', 'isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>";'))
extension_product = obj('extension-product', 'isa = PBXFileReference; explicitFileType = wrapper.app-extension; includeInIndex = 0; path = RiilayShare.appex; sourceTree = BUILT_PRODUCTS_DIR;')
product = obj('product', 'isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = Relay.app; sourceTree = BUILT_PRODUCTS_DIR;')
app_group = obj('app-group', f'isa = PBXGroup; children = ({",".join(group_ids)},); path = Relay; sourceTree = "<group>";')
products = obj('products-group', f'isa = PBXGroup; children = ({product},{extension_product},); name = Products; sourceTree = "<group>";')
main_group = obj('main-group', f'isa = PBXGroup; children = ({app_group},{products},); sourceTree = "<group>";')
sources = obj('sources', f'isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = ({",".join(source_ids)},); runOnlyForDeploymentPostprocessing = 0;')
resources = obj('resources', f'isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = ({",".join(resource_ids)},); runOnlyForDeploymentPostprocessing = 0;')
frameworks = obj('frameworks', 'isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')

base = {
    'ALWAYS_SEARCH_USER_PATHS': 'NO', 'CLANG_ENABLE_MODULES': 'YES', 'CLANG_ENABLE_OBJC_ARC': 'YES',
    'IPHONEOS_DEPLOYMENT_TARGET': '16.4', 'SDKROOT': 'iphoneos', 'SWIFT_VERSION': '5.0',
    'SWIFT_STRICT_CONCURRENCY': 'minimal', 'ENABLE_USER_SCRIPT_SANDBOXING': 'YES',
}
target = {
    'ASSETCATALOG_COMPILER_APPICON_NAME': 'AppIcon', 'CODE_SIGN_STYLE': 'Automatic',
    # The final MARKETING_VERSION component also names exported IPAs (v25).
    # Advance that component for each user-facing release, separately from build.
    'CURRENT_PROJECT_VERSION': '30', 'MARKETING_VERSION': '1.1.25',
    'GENERATE_INFOPLIST_FILE': 'NO', 'INFOPLIST_FILE': 'Relay/Info.plist',
    'PRODUCT_BUNDLE_IDENTIFIER': 'dev.relay.transfer', 'PRODUCT_NAME': '$(TARGET_NAME)',
    'TARGETED_DEVICE_FAMILY': '1,2', 'SUPPORTED_PLATFORMS': 'iphoneos iphonesimulator',
    'SWIFT_EMIT_LOC_STRINGS': 'YES', 'CODE_SIGN_ENTITLEMENTS': 'Relay/Relay.entitlements',
    'LD_RUNPATH_SEARCH_PATHS': '$(inherited) @executable_path/Frameworks', 'RIILAY_APP_GROUP': app_group_identifier,
}
def config(name, values, title):
    settings = ' '.join(f'{key} = {quote(value)};' for key, value in sorted(values.items()))
    return obj(name, f'isa = XCBuildConfiguration; buildSettings = {{ {settings} }}; name = {title};')

project_debug = config('project-debug', {**base, 'SWIFT_OPTIMIZATION_LEVEL': '-Onone', 'DEBUG_INFORMATION_FORMAT': 'dwarf', 'SWIFT_ACTIVE_COMPILATION_CONDITIONS': 'DEBUG', 'ONLY_ACTIVE_ARCH': 'YES'}, 'Debug')
project_release = config('project-release', {**base, 'SWIFT_COMPILATION_MODE': 'wholemodule', 'SWIFT_OPTIMIZATION_LEVEL': '-O', 'DEBUG_INFORMATION_FORMAT': 'dwarf-with-dsym', 'ENABLE_NS_ASSERTIONS': 'NO'}, 'Release')
target_debug = config('target-debug', target, 'Debug')
target_release = config('target-release', target, 'Release')
project_configs = obj('project-configs', f'isa = XCConfigurationList; buildConfigurations = ({project_debug},{project_release},); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;')
target_configs = obj('target-configs', f'isa = XCConfigurationList; buildConfigurations = ({target_debug},{target_release},); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;')
shared_names = {'Models.swift', 'MessageHistory.swift', 'StorageRules.swift', 'StoragePolicy.swift', 'Drive.swift', 'GoogleAuth.swift', 'SharedInbox.swift', 'SharedSender.swift', 'IncomingItems.swift'}
share_sources = [obj('share-build:' + name, f'isa = PBXBuildFile; fileRef = {identifier("ref:" + name)};') for name in sorted(shared_names)]
share_refs = []
for file in sorted(extension.glob('*.swift')):
    ref = obj('share-ref:' + file.name, f'isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = {quote(file.name)}; sourceTree = "<group>";')
    share_sources.append(obj('share-build:' + file.name, f'isa = PBXBuildFile; fileRef = {ref};'))
    share_refs.append(ref)
share_group = obj('share-group', f'isa = PBXGroup; children = ({",".join(share_refs)},); path = RiilayShare; sourceTree = "<group>";')
# Add the group to the already-emitted main group.
objects = [(kind, line.replace(f'children = ({app_group},{products},);', f'children = ({app_group},{share_group},{products},);')) for kind, line in objects]
share_phase = obj('share-sources', f'isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = ({",".join(share_sources)},); runOnlyForDeploymentPostprocessing = 0;')
share_frameworks = obj('share-frameworks', 'isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')
share_resources = obj('share-resources', 'isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')
share_settings = {key: value for key, value in target.items() if key != 'ASSETCATALOG_COMPILER_APPICON_NAME'}
share_settings.update({'PRODUCT_BUNDLE_IDENTIFIER': 'dev.relay.transfer.Share', 'PRODUCT_NAME': 'RiilayShare', 'INFOPLIST_FILE': 'RiilayShare/Info.plist', 'CODE_SIGN_ENTITLEMENTS': 'RiilayShare/RiilayShare.entitlements', 'APPLICATION_EXTENSION_API_ONLY': 'YES', 'SKIP_INSTALL': 'YES', 'SWIFT_ACTIVE_COMPILATION_CONDITIONS': '$(inherited) RIILAY_SHARE_EXTENSION', 'LD_RUNPATH_SEARCH_PATHS': '$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'})
share_debug = config('share-debug', share_settings, 'Debug')
share_release = config('share-release', share_settings, 'Release')
share_configs = obj('share-configs', f'isa = XCConfigurationList; buildConfigurations = ({share_debug},{share_release},); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;')
share_target = obj('share-target', f'isa = PBXNativeTarget; buildConfigurationList = {share_configs}; buildPhases = ({share_phase},{share_frameworks},{share_resources},); buildRules = (); dependencies = (); name = RiilayShare; productName = RiilayShare; productReference = {extension_product}; productType = "com.apple.product-type.app-extension";')
proxy = obj('share-proxy', f'isa = PBXContainerItemProxy; containerPortal = {identifier("project")}; proxyType = 1; remoteGlobalIDString = {share_target}; remoteInfo = RiilayShare;')
dependency = obj('share-dependency', f'isa = PBXTargetDependency; target = {share_target}; targetProxy = {proxy};')
embedded = obj('share-embedded', f'isa = PBXBuildFile; fileRef = {extension_product}; settings = {{ ATTRIBUTES = (CodeSignOnCopy,RemoveHeadersOnCopy,); }};')
embed_phase = obj('embed-extensions', f'isa = PBXCopyFilesBuildPhase; buildActionMask = 2147483647; dstPath = ""; dstSubfolderSpec = 13; files = ({embedded},); name = "Embed App Extensions"; runOnlyForDeploymentPostprocessing = 0;')
native_target = obj('target', f'isa = PBXNativeTarget; buildConfigurationList = {target_configs}; buildPhases = ({sources},{frameworks},{resources},{embed_phase},); buildRules = (); dependencies = ({dependency},); name = Relay; productName = Relay; productReference = {product}; productType = "com.apple.product-type.application";')
capabilities = 'SystemCapabilities = { com.apple.ApplicationGroups.iOS = { enabled = 1; }; };'
root_id = obj('project', f'isa = PBXProject; attributes = {{ LastUpgradeCheck = 2660; LastSwiftUpdateCheck = 2660; TargetAttributes = {{ {native_target} = {{ CreatedOnToolsVersion = 26.6; {capabilities} }}; {share_target} = {{ CreatedOnToolsVersion = 26.6; {capabilities} }}; }}; }}; buildConfigurationList = {project_configs}; compatibilityVersion = "Xcode 14.0"; developmentRegion = en; hasScannedForEncodings = 0; knownRegions = (en,Base,); mainGroup = {main_group}; productRefGroup = {products}; projectDirPath = ""; projectRoot = ""; targets = ({native_target},{share_target},);')
sections = '\n'.join(f'/* Begin {kind} section */\n' + '\n'.join(line for item_kind, line in objects if item_kind == kind) + f'\n/* End {kind} section */' for kind in sorted({kind for kind, _ in objects}))
content = '// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {};\n\tobjectVersion = 56;\n\tobjects = {\n' + sections + f'\n\t}};\n\trootObject = {root_id};\n}}\n'
(project / 'project.pbxproj').write_text(content, encoding='utf-8', newline='\n')

scheme_dir = project / 'xcshareddata' / 'xcschemes'
scheme_dir.mkdir(parents=True, exist_ok=True)
reference = f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{native_target}" BuildableName="Relay.app" BlueprintName="Relay" ReferencedContainer="container:Relay.xcodeproj"/>'
scheme = f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="2660" version="1.3">
 <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{reference}</BuildActionEntry></BuildActionEntries></BuildAction>
 <TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES"><Testables/></TestAction>
 <LaunchAction buildConfiguration="Release" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0">{reference}</BuildableProductRunnable></LaunchAction>
 <ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" savedToolIdentifier="" useCustomWorkingDirectory="NO" debugDocumentVersioning="YES"><BuildableProductRunnable runnableDebuggingMode="0">{reference}</BuildableProductRunnable></ProfileAction>
 <AnalyzeAction buildConfiguration="Debug"/>
 <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>
'''
(scheme_dir / 'Relay.xcscheme').write_text(scheme, encoding='utf-8', newline='\n')
workspace = project / 'project.xcworkspace'
workspace.mkdir(exist_ok=True)
(workspace / 'contents.xcworkspacedata').write_text('<?xml version="1.0" encoding="UTF-8"?><Workspace version="1.0"><FileRef location="self:"/></Workspace>\n', encoding='utf-8')

with (root / 'mobile' / 'config' / 'GoogleOAuthClient.plist').open('rb') as stream:
    google = plistlib.load(stream)
assert google['BUNDLE_ID'] == target['PRODUCT_BUNDLE_IDENTIFIER']
info = {
    'CFBundleDevelopmentRegion': 'en', 'CFBundleDisplayName': 'riilay', 'CFBundleExecutable': '$(EXECUTABLE_NAME)',
    'CFBundleIdentifier': '$(PRODUCT_BUNDLE_IDENTIFIER)', 'CFBundleInfoDictionaryVersion': '6.0',
    'CFBundleName': 'riilay', 'CFBundlePackageType': 'APPL', 'CFBundleShortVersionString': '$(MARKETING_VERSION)',
    'CFBundleVersion': '$(CURRENT_PROJECT_VERSION)', 'LSRequiresIPhoneOS': True,
    'UIApplicationSceneManifest': {'UIApplicationSupportsMultipleScenes': False},
    'UILaunchScreen': {},
    'UISupportedInterfaceOrientations': ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight'],
    'RiilayAppGroup': '$(RIILAY_APP_GROUP)',
    'GoogleClientID': google['CLIENT_ID'], 'GoogleRedirectScheme': google['REVERSED_CLIENT_ID'],
    'CFBundleURLTypes': [{'CFBundleURLName': 'Google OAuth', 'CFBundleURLSchemes': [google['REVERSED_CLIENT_ID']]}],
    'NSCameraUsageDescription': 'Take a photo to send privately through riilay.',
    'NSPhotoLibraryAddUsageDescription': 'Save images you choose from riilay to your Photos library.',
    'NSPhotoLibraryUsageDescription': 'Choose photos to send through your private riilay Google Drive folder.',
    'ITSAppUsesNonExemptEncryption': False,
}
with (app / 'Info.plist').open('wb') as stream:
    plistlib.dump(info, stream, sort_keys=True)
share_info = {key: info[key] for key in ['CFBundleDevelopmentRegion', 'CFBundleDisplayName', 'CFBundleExecutable', 'CFBundleIdentifier', 'CFBundleInfoDictionaryVersion', 'CFBundleShortVersionString', 'CFBundleVersion', 'GoogleClientID', 'GoogleRedirectScheme', 'RiilayAppGroup', 'ITSAppUsesNonExemptEncryption']}
activation = 'SUBQUERY(extensionItems, $item, $item.attributedContentText != NIL OR SUBQUERY($item.attachments, $attachment, ANY $attachment.registeredTypeIdentifiers UTI-CONFORMS-TO "public.data" OR ANY $attachment.registeredTypeIdentifiers UTI-CONFORMS-TO "public.url" OR ANY $attachment.registeredTypeIdentifiers UTI-CONFORMS-TO "public.text").@count > 0).@count > 0'
share_info.update({'CFBundleName': 'RiilayShare', 'CFBundlePackageType': 'XPC!', 'NSExtension': {'NSExtensionPointIdentifier': 'com.apple.share-services', 'NSExtensionPrincipalClass': '$(PRODUCT_MODULE_NAME).ShareViewController', 'NSExtensionAttributes': {'NSExtensionActivationRule': activation}}})
with (extension / 'Info.plist').open('wb') as stream: plistlib.dump(share_info, stream, sort_keys=True)
for folder, name in [(app, 'Relay.entitlements'), (extension, 'RiilayShare.entitlements')]:
    with (folder / name).open('wb') as stream: plistlib.dump({'com.apple.security.application-groups': ['$(RIILAY_APP_GROUP)']}, stream)
(app / 'Assets.xcassets' / 'Contents.json').write_text(json.dumps({'info': {'author': 'xcode', 'version': 1}}, indent=2) + '\n', encoding='utf-8')
(app / 'Assets.xcassets' / 'AppIcon.appiconset' / 'Contents.json').write_text(json.dumps({'images': [{'filename': 'AppIcon.png', 'idiom': 'universal', 'platform': 'ios', 'size': '1024x1024'}], 'info': {'author': 'xcode', 'version': 1}}, indent=2) + '\n', encoding='utf-8')

destination = root / 'release' / 'Relay-iOS-Xcode.zip'
destination.parent.mkdir(exist_ok=True)
files = sorted(path for path in source.rglob('*') if path.is_file() and not any(part in ('build', 'build-signed', 'output', 'xcuserdata') for part in path.relative_to(source).parts))
with zipfile.ZipFile(destination, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for file in files:
        relative = file.relative_to(source).as_posix()
        if file.suffix in ('.p12', '.p8', '.mobileprovision') or 'client_secret' in relative:
            raise ValueError('Private signing/OAuth data must never be bundled')
        entry = zipfile.ZipInfo('Relay-iOS/' + relative)
        entry.create_system = 3
        entry.external_attr = (0o100755 if file.suffix == '.command' else 0o100644) << 16
        entry.compress_type = zipfile.ZIP_DEFLATED
        data = file.read_bytes()
        if file.suffix in ('.swift', '.command', '.md', '.pbxproj', '.xcscheme'):
            data = data.replace(b'\r\n', b'\n')
        archive.writestr(entry, data)
with zipfile.ZipFile(destination) as archive:
    assert archive.testzip() is None
    assert 'Relay-iOS/Relay.xcodeproj/project.pbxproj' in archive.namelist()
    assert 'Relay-iOS/Export Unsigned IPA.command' in archive.namelist()
    assert not any('/node_modules/' in name or '/Pods/' in name for name in archive.namelist())
print(f'{destination} ({destination.stat().st_size / 1024**2:.2f} MB, {len(files)} files)')
