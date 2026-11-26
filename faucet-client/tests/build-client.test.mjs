import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const source = new URL('../build-client.js', import.meta.url);
const assets = ['powfaucet.js', ...['sc', 'cn', 'a2', 'nm'].map(x => `powfaucet-worker-${x}.js`)];
function runCompiler(mode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pow-build-client-'));
  const client = path.join(root, 'faucet-client');
  fs.mkdirSync(client);
  for (const kind of ['js', 'css']) fs.mkdirSync(path.join(root, 'static', kind), { recursive: true });
  for (const name of assets) fs.writeFileSync(path.join(root, 'static/js', name), 'previous build');
  fs.writeFileSync(path.join(root, 'static/css/powfaucet.css'), 'previous build');
  fs.writeFileSync(path.join(client, 'package.json'), '{"type":"module"}');
  fs.copyFileSync(source, path.join(client, 'build-client.js'));
  // Exercise the real entrypoint without installing webpack. Only the compiler callback is controlled.
  fs.writeFileSync(path.join(client, 'loader.mjs'), `
import { registerHooks } from 'node:module';
const compiler = ${JSON.stringify(`
import fs from 'node:fs';
import path from 'node:path';
export default function webpack() { return { options: {}, run(callback) {
  const mode = process.env.POW_TEST_COMPILER;
  if (mode === 'fatal') return callback(new Error('compiler callback failure'));
  if (mode === 'success' || mode === 'incomplete') {
    const outputs = ${JSON.stringify([...assets, 'powfaucet.css'])};
    if (mode === 'incomplete') outputs.pop();
    for (const name of outputs) fs.writeFileSync(path.join(process.cwd(), 'dist', name), 'fresh build');
  }
  callback(null, { hasErrors: () => mode === 'errors', toJson: () => ({ errors: mode === 'errors' ? ['module compilation failed'] : [] }), toString: () => mode === 'errors' ? 'module compilation failed' : 'compiled successfully' });
} }; }
`)};
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'webpack') return { url: 'data:text/javascript,' + encodeURIComponent(compiler), shortCircuit: true };
  if (specifier === './webpack.config.js') return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  return next(specifier, context);
} });
`);
  const result = spawnSync(process.execPath, ['--import', './loader.mjs', './build-client.js'], {
    cwd: client, env: { ...process.env, POW_TEST_COMPILER: mode }, encoding: 'utf8', timeout: 10000,
  });
  const content = fs.readFileSync(path.join(root, 'static/js/powfaucet.js'), 'utf8');
  fs.rmSync(root, { recursive: true, force: true });
  return { ...result, content };
}

test('compiler stats errors fail even when stale static assets exist', () => {
  const result = runCompiler('errors');
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /module compilation failed/);
  assert.equal(result.content, 'previous build');
});
test('successful compiler copies newly produced assets', () => {
  const result = runCompiler('success');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.content, 'fresh build');
});
test('missing compiler output fails before replacing existing static assets', () => {
  const result = runCompiler('incomplete');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /powfaucet\.css/);
  assert.equal(result.content, 'previous build');
});
test('fatal compiler callback errors fail before static publication', () => {
  const result = runCompiler('fatal');
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal(result.content, 'previous build');
});
