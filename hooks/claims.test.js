#!/usr/bin/env node
// Self-check for the rl-claims.js store lock. Runs against a temp home (takes ~6 s: one case waits
// out the lock timeout).   node hooks/claims.test.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { spawn, spawnSync } = require('child_process');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-claims-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
for (const k of Object.keys(env)) if (/^CLAUDE_(RL|FLEET)_|^CLAUDE_CONFIG_DIR$/.test(k)) delete env[k];
const CLAIMS = path.join(__dirname, 'rl-claims.js');
const dir = path.join(home, '.claude', 'rl-claims');
const lock = path.join(dir, 'claims.json.lock');
const store = () => JSON.parse(fs.readFileSync(path.join(dir, 'claims.json'), 'utf8'));
const payload = i => JSON.stringify({ session: `s${i}`, agent: 'worker', files: [path.join(home, `f${i}.js`)] });
const claimAsync = i => new Promise(done => {
  const p = spawn(process.execPath, [CLAIMS, 'claim'], { env, stdio: ['pipe', 'ignore', 'ignore'] });
  p.on('close', done);
  p.stdin.end(payload(i));
});
const claimSync = i => spawnSync(process.execPath, [CLAIMS, 'claim'], { input: payload(i), env, encoding: 'utf8' });

(async () => {
  // 1. 12 concurrent claims on different files: none is lost
  const codes = await Promise.all([...Array(12).keys()].map(claimAsync));
  assert.deepStrictEqual(codes, Array(12).fill(0));
  assert.strictEqual(store().claims.length, 12);

  // 2. a lock left by a crashed process (older than 10 s) is taken over
  fs.writeFileSync(lock, '');
  const old = new Date(Date.now() - 20000);
  fs.utimesSync(lock, old, old);
  let t0 = Date.now();
  let r = claimSync(100);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(Date.now() - t0 < 3000, 'stale lock takeover was slow');
  assert.strictEqual(store().claims.length, 13);

  // 3. a live lock is never stolen: the caller waits, then gives up
  fs.writeFileSync(lock, '');
  t0 = Date.now();
  r = claimSync(101);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /store locked/);
  assert.ok(Date.now() - t0 >= 4500, 'gave up before the lock timeout');
  assert.strictEqual(store().claims.length, 13);
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['claims.json', 'claims.json.lock']); // no leftover takeover files

  fs.rmSync(home, { recursive: true, force: true });
  console.log('claims.test.js: ok');
})().catch(e => { console.error(e); process.exit(1); });
