// Lets Metro bundle the shared TypeScript package that sits next to this app (../packages/shared).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const shared = path.resolve(__dirname, '../packages/shared');

config.watchFolders = [...(config.watchFolders ?? []), shared];
// the shared package has no packages of its own; anything it imports comes from this app
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

module.exports = config;
