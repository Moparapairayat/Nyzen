/*
 * Runs the shared package's unit tests with Node's own test runner, no extra dependencies:
 * TypeScript is transpiled on the fly and the few native modules the logic touches are stubbed.
 *
 *   node test/run.cjs            every *.test.ts under test/
 *   node test/run.cjs money      only files whose name contains "money"
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');

globalThis.__DEV__ = false;

const STUBS = {
  'react-native': { Platform: { OS: 'android', select: (options) => options.android ?? options.default } },
  'expo-secure-store': {
    getItemAsync: async () => null,
    setItemAsync: async () => undefined,
    deleteItemAsync: async () => undefined,
  },
};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request in STUBS) return `stub:${request}`;
  return resolve.call(this, request, ...rest);
};
for (const [name, exports] of Object.entries(STUBS)) {
  const stub = new Module(`stub:${name}`);
  stub.exports = exports;
  stub.loaded = true;
  require.cache[`stub:${name}`] = stub;
}

require.extensions['.ts'] = (module, file) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: file,
  });
  module._compile(outputText, file);
};

const filter = process.argv[2] ?? '';
const dir = __dirname;
const files = fs
  .readdirSync(dir)
  .filter((name) => name.endsWith('.test.ts') && name.includes(filter))
  .sort();
if (!files.length) {
  console.error(`No tests match "${filter}".`);
  process.exit(1);
}
for (const name of files) require(path.join(dir, name));
