import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(path.join(root, 'mobile', 'package.json'));
const project = require('xcode').project(path.join(root, 'ios-native/Relay.xcodeproj/project.pbxproj'));
project.parseSync();
const o = project.hash.project.objects;
const objects = kind => Object.entries(o[kind]).filter(([, value]) => typeof value === 'object');
const targets = objects('PBXNativeTarget');
assert.equal(targets.length, 2);
const [, app] = targets.find(([, value]) => value.name === 'Relay');
const [shareID, share] = targets.find(([, value]) => value.name === 'RiilayShare');
function sources(target) {
  const phase = target.buildPhases.map(id => o.PBXSourcesBuildPhase[id]).find(Boolean);
  return phase.files.map(id => JSON.parse(o.PBXFileReference[o.PBXBuildFile[id].fileRef].path));
}
assert.deepEqual(sources(app).sort(), fs.readdirSync(path.join(root, 'ios-native/Relay')).filter(name => name.endsWith('.swift')).sort());
assert(sources(share).includes('ShareViewController.swift'));
for (const name of ['Drive.swift','GoogleAuth.swift','Models.swift','MessageHistory.swift','StoragePolicy.swift','StorageRules.swift','SharedInbox.swift','SharedSender.swift','IncomingItems.swift']) assert(sources(share).includes(name));
for (const name of ['RelayApp.swift','RelayStore.swift','ContentView.swift','SettingsView.swift','NativeGlassBars.swift','MenuImagePreview.swift','VideoPreview.swift','InlineVideo.swift']) assert(!sources(share).includes(name));
assert(app.dependencies.some(id => o.PBXTargetDependency[id].target === shareID));
assert(app.buildPhases.some(id => o.PBXCopyFilesBuildPhase[id]?.dstSubfolderSpec === 13));
const resourcePhase=app.buildPhases.map(id=>o.PBXResourcesBuildPhase[id]).find(Boolean);
assert(resourcePhase.files.some(id=>o.PBXFileReference[o.PBXBuildFile[id].fileRef].path==='"WebUI"'));
const html=fs.readFileSync(path.join(root,'ios-native/Relay/WebUI/index.html'),'utf8');
assert(html.includes('<script defer src="./assets/'));
assert(!html.includes('type="module"'));
const configs = target => o.XCConfigurationList[target.buildConfigurationList].buildConfigurations.map(id => o.XCBuildConfiguration[id].buildSettings);
for (const config of configs(share)) {
  assert(config.SWIFT_ACTIVE_COMPILATION_CONDITIONS.includes('RIILAY_SHARE_EXTENSION'));
  assert.equal(config.APPLICATION_EXTENSION_API_ONLY, '"YES"');
  assert.equal(config.PRODUCT_BUNDLE_IDENTIFIER, '"dev.relay.transfer.Share"');
}
for (const config of configs(app)) {
  assert.equal(config.PRODUCT_BUNDLE_IDENTIFIER, '"dev.relay.transfer"');
  assert.equal(config.MARKETING_VERSION, '"1.1.25"');
  assert.equal(config.CURRENT_PROJECT_VERSION, '"30"');
}
console.log(`PASS: Xcode graph, ${sources(app).length} app sources, ${sources(share).length} extension sources, embedding, dependencies, identities and compilation flags.`);
