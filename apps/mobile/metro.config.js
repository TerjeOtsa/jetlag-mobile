const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

config.watchFolders = [
  ...new Set([...(config.watchFolders || []), path.resolve(workspaceRoot, "packages")])
];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules")
];
// Metro v0.83+ no longer exports the internal exclusionList helper.
// A direct regex keeps infra docker volume artifacts out of the watcher.
config.resolver.blockList = /.*[\\\/]infra[\\\/]\.data[\\\/].*/;

module.exports = config;
