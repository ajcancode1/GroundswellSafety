// Expo 51 / Metro 0.80 — fix EMFILE on macOS without watchman or fsevents.
//
// Root cause: NodeWatcher calls fs.watch() once per directory. With 5,000+
// dirs in node_modules, macOS hits kern.maxfilesperproc (~10,240) even with
// ulimit raised. Fix: intercept fs.watch() and return a no-op EventEmitter for
// any path inside node_modules. The crawler still uses fs.readdir (no fd limit)
// so module resolution is unaffected. Only live change-watching is skipped for
// node_modules, which is correct — you never edit those files during dev.

const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

class NoopWatcher extends EventEmitter {
  close() {}
}

const _fsWatch = fs.watch.bind(fs);
fs.watch = function patchedWatch(filename, options, listener) {
  const abs = typeof filename === 'string' ? path.resolve(filename) : '';
  if (abs.includes(path.sep + 'node_modules' + path.sep) ||
      abs.endsWith(path.sep + 'node_modules')) {
    return new NoopWatcher();
  }
  return _fsWatch(filename, options, listener);
};

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.useWatchman = false;

module.exports = config;
