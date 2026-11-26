import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const entrypoint = fileURLToPath(new URL('entrypoint.sh', import.meta.url));
const service = `#!${process.execPath}
const { existsSync, writeFileSync } = require('node:fs');
const { basename, join } = require('node:path');
const name = basename(process.argv[1]);
const { TEST_DIR, EXITING_SERVICE, EXITING_STATUS, EXIT_IMMEDIATELY } = process.env;
const ready = join(TEST_DIR, 'ready');
if (name === EXITING_SERVICE) {
  if (EXIT_IMMEDIATELY === '1') process.exit(Number(EXITING_STATUS));
  setInterval(() => {
    if (existsSync(ready)) process.exit(Number(EXITING_STATUS));
  }, 10);
} else {
  process.on(name === 'nginx' ? 'SIGQUIT' : 'SIGTERM', () => {
    writeFileSync(join(TEST_DIR, 'stopped'), name);
    process.exit(0);
  });
  writeFileSync(ready, '');
  setTimeout(() => process.exit(99), 3000);
}
`;

for (const { exiting, status, expected, peer, immediate } of [
  { exiting: 'node', status: 42, expected: 42, peer: 'nginx' },
  { exiting: 'nginx', status: 23, expected: 23, peer: 'node' },
  { exiting: 'nginx', status: 0, expected: 1, peer: 'node' },
  { exiting: 'nginx', status: 23, expected: 23, immediate: true },
]) {
  const name = immediate
    ? `entrypoint propagates an immediate ${exiting} exit ${status}`
    : `entrypoint stops ${peer} when ${exiting} exits ${status}`;
  test(name, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'powfaucet-entrypoint-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    for (const command of ['nginx', 'node']) {
      writeFileSync(join(dir, command), service, { mode: 0o755 });
    }

    const result = spawnSync('bash', [entrypoint], {
      encoding: 'utf8',
      env: {
        ...process.env,
        DISABLE_NGINX: '',
        FAUCET_NGINX_LOG: '0',
        PATH: `${dir}:${process.env.PATH}`,
        TEST_DIR: dir,
        EXITING_SERVICE: exiting,
        EXITING_STATUS: String(status),
        EXIT_IMMEDIATELY: immediate ? '1' : '0',
      },
      timeout: 5000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, expected, result.stderr);
    if (peer) assert.equal(readFileSync(join(dir, 'stopped'), 'utf8').trim(), peer);
  });
}
