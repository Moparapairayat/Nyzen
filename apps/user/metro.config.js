const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch the whole workspace so @nyzen/mobile-shared triggers rebuilds.
config.watchFolders = [workspaceRoot];

// npm workspaces hoist dependencies to the repo root, so both locations must
// be searched — app-local first, then the hoisted root.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Prevent Metro from walking further up and picking a second copy of React.
config.resolver.disableHierarchicalLookup = true;

// Packages that only exist on a phone get a small browser stand-in, so the same
// app can be opened in a browser for demos.
const WEB_SHIMS = {
  'expo-secure-store': 'secure-store.js',
  'react-native-onesignal': 'onesignal.js',
  '@didit-protocol/sdk-react-native': 'didit.js',
  'expo-local-authentication': 'local-authentication.js',
  'react-native-view-shot': 'view-shot.js',
  'expo-media-library': 'media-library.js',
  'expo-contacts': 'contacts.js',
  'react-native-webview': 'webview.js',
};

const defaultResolveRequest = config.resolver.resolveRequest;

// Every image, font and icon in an app registers itself in one shared list, and
// is looked up again by its position in that list. Expo swaps this list for a
// copy of its own, but only for files inside node_modules, so in a workspace like
// ours the app's own images land in one list and are read back from the other:
// each image then loads some other asset's bytes and fails as "unknown image
// format". Pinning the list to a single module keeps one list for everything.
const ASSET_REGISTRY = /^@react-native\/assets-registry\/registry(\.js)?$/;
const assetRegistryPath = require.resolve('@react-native/assets-registry/registry', {
  paths: [projectRoot, workspaceRoot],
});

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const shim = platform === 'web' ? WEB_SHIMS[moduleName] : undefined;
  if (shim) {
    return { type: 'sourceFile', filePath: path.resolve(projectRoot, 'web-shims', shim) };
  }

  // The browser has its own asset handling, so this only applies to the phone.
  if ((platform === 'android' || platform === 'ios') && ASSET_REGISTRY.test(moduleName)) {
    return { type: 'sourceFile', filePath: assetRegistryPath };
  }

  return (defaultResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
