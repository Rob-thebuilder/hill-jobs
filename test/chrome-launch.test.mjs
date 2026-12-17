import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const LIB = new URL('../scripts/lib/chrome.mjs', import.meta.url).href;

// Runs launchChrome against a stand-in "Chrome" script and reports how many times it was started.
async function launches(script) {
  const dir = await mkdtemp(path.join(tmpdir(), 'wah-fake-chrome-'));
  try {
    const log = path.join(dir, 'starts');
    const fake = path.join(dir, 'chrome');
    await writeFile(fake, `#!/bin/sh\necho start >> "${log}"\n${script}\n`);
    await chmod(fake, 0o755);
    const code = `import { launchChrome } from ${JSON.stringify(LIB)}; launchChrome({ timeout: 1500 }).catch((e) => { console.log(e.message); process.exit(0); });`;
    const message = await new Promise((resolve, reject) =>
      execFile(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, CHROME: fake, CHROME_FLAGS: '' }, timeout: 20_000 }, (err, out) => (err ? reject(err) : resolve(out.trim()))),
    );
    return { starts: (await readFile(log, 'utf8')).trim().split('\n').length, message };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('a Chrome that hangs at startup is tried twice, then reported', async () => {
  const { starts, message } = await launches('exec sleep 30');
  assert.equal(starts, 2);
  assert.match(message, /Chrome did not start/);
});

test('a Chrome that exits with an error is reported at once, not retried', async () => {
  const { starts, message } = await launches('exit 3');
  assert.equal(starts, 1);
  assert.match(message, /exited early \(3\)/);
});
