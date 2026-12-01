/**
 * @jest-environment node
 */

// Drives every abort branch and the success path of
// .claude/skills/go-live-prod/step2_as_ubuntu.sh against local stubs: a bare
// "origin" staging repo, a clone standing in for host-c's staging checkout, a
// fake prod_deploy.sh and a fake running git_sync.sh. The helper's host paths,
// its owner and its sudo wrapper are rewritten to point at the sandbox.

import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { spawn, spawnSync } from 'child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HELPER = path.resolve(__dirname, '../../.claude/skills/go-live-prod/step2_as_ubuntu.sh');

// Git exports GIT_DIR (and friends) to hooks, and Husky's pre-push runs this
// suite. Inherited, they make every `git` below - and the helper's own git
// calls - act on the guia_js repository instead of the sandbox: commits into
// it, and `git push origin HEAD:master` to its real origin. Strip them from
// every child process.
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

// The script-path part of the helper's "deploy already running" pgrep pattern.
const RUNNING_PATTERN = '[^ ]*(git_sync|';

// The helper needs bash, git, flock and procps' `pgrep -a`. The Alpine test
// image has none of bash/procps, so skip there rather than fail.
const toolsPresent =
  spawnSync('bash', ['-c', 'command -v git && command -v flock && pgrep -af "^no-such-process$"; [ $? -le 1 ]'], {
    stdio: 'ignore',
    env: childEnv,
  }).status === 0;
const describeIfTools = toolsPresent ? describe : describe.skip;

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: childEnv });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
};
const stop = (child) =>
  new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill();
  });
const git = (cwd, ...args) =>
  run('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], cwd);

describeIfTools('go-live-prod step2_as_ubuntu.sh', () => {
  let box;
  let staging;
  let other;
  let shas;
  let script;

  const commitAndPush = (repo, msg) => {
    git(repo, 'commit', '-q', '--allow-empty', '-m', msg);
    git(repo, 'push', '-q', 'origin', 'HEAD:master');
    return git(repo, 'rev-parse', 'HEAD');
  };

  const helper = (args, { transform = (s) => s } = {}) => {
    writeFileSync(script, transform(sandboxed));
    return spawnSync('bash', [script, ...args], { cwd: box, encoding: 'utf8', env: childEnv });
  };

  let sandboxed;

  beforeEach(() => {
    box = mkdtempSync(path.join(os.tmpdir(), 'step2-'));
    const gh = path.join(box, 'gh');
    staging = path.join(gh, 'mpbarbosa.com');
    other = path.join(box, 'other');
    mkdirSync(path.join(gh, 'devops/copa_2026'), { recursive: true });
    mkdirSync(path.join(box, 'www/guia_js'), { recursive: true });
    mkdirSync(path.join(box, 'www/.backups/backup_1'), { recursive: true });
    mkdirSync(path.join(box, 'bin'));

    git(box, 'init', '-q', '--bare', '-b', 'master', 'origin.git');
    git(box, 'clone', '-q', 'origin.git', staging);
    const one = commitAndPush(staging, 'one');
    git(staging, 'branch', '-q', '-u', 'origin/master');
    git(box, 'clone', '-q', 'origin.git', other);
    const two = commitAndPush(other, 'two');
    const three = commitAndPush(other, 'three');
    shas = { one, two, three };

    const deploy = path.join(gh, 'devops/copa_2026/prod_deploy.sh');
    writeFileSync(deploy, '#!/bin/bash\necho "Step 2 completed successfully"\n');
    chmodSync(deploy, 0o755);
    writeFileSync(path.join(box, 'www/guia_js/index.html'), '<script src="assets/main-ABC.js">\n');

    sandboxed = readFileSync(HELPER, 'utf8')
      .replace(/^OWNER=.*$/m, `OWNER=${os.userInfo().username}`)
      .replace(/^GH=.*$/m, `GH=${gh}`)
      .replace(/^BACKUPS=.*$/m, `BACKUPS=${box}/www/.backups`)
      .replace(/^WEB_INDEX=.*$/m, `WEB_INDEX=${box}/www/guia_js/index.html`)
      .replace(/^LOCK=.*$/m, `LOCK=${box}/step2.lock`)
      .replace(/^as_owner\(\) .*$/m, 'as_owner() { if [ "$1" = bash ]; then shift 2; "$1"; else "$@"; fi; }')
      // The "deploy already running" check is machine-wide; on a dev box that
      // runs the real git_sync cron it fired whenever the cron did. Only count
      // scripts inside this sandbox (the fake git_sync.sh lives in box/bin).
      .replace(RUNNING_PATTERN, () => `${box.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${RUNNING_PATTERN}`);
    if (!sandboxed.includes(`/${RUNNING_PATTERN}`)) {
      throw new Error(`step2_as_ubuntu.sh no longer contains "${RUNNING_PATTERN}"; update the sandboxing above`);
    }
    script = path.join(box, 'helper.sh');
  });

  afterEach(() => {
    rmSync(box, { recursive: true, force: true });
  });

  const head = () => git(staging, 'rev-parse', 'HEAD');

  test('rejects a missing or abbreviated SHA', () => {
    for (const args of [[], [shas.two.slice(0, 7)]]) {
      const r = helper(args);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/full 40-character SHA/);
    }
    expect(head()).toBe(shas.one);
  });

  test('refuses a dirty staging checkout', () => {
    writeFileSync(path.join(staging, 'stray.txt'), 'x');
    const r = helper([shas.two]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/local changes/);
    expect(head()).toBe(shas.one);
  });

  test('refuses while git_sync is running', async () => {
    const sync = path.join(box, 'bin/git_sync.sh');
    writeFileSync(sync, '#!/bin/bash\nsleep 5\n');
    chmodSync(sync, 0o755);
    const child = spawn('/bin/bash', [sync], { stdio: 'ignore', env: childEnv });
    try {
      await new Promise((r) => setTimeout(r, 300));
      const r = helper([shas.two]);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/already running/);
    } finally {
      await stop(child);
    }
    expect(head()).toBe(shas.one);
  });

  test('refuses while another run holds the lock', async () => {
    const holder = spawn('flock', [path.join(box, 'step2.lock'), 'sleep', '5'], { stdio: 'ignore', env: childEnv });
    try {
      await new Promise((r) => setTimeout(r, 300));
      const r = helper([shas.two]);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/holds/);
    } finally {
      await stop(holder);
    }
  });

  test('refuses a SHA that is not in the staging repo', () => {
    const r = helper(['0'.repeat(40)]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/not in the staging repo/);
    expect(head()).toBe(shas.one);
  });

  test('refuses a SHA behind the checkout, leaving it in place', () => {
    git(staging, 'fetch', '-q');
    git(staging, 'merge', '-q', '--ff-only', shas.two);
    const r = helper([shas.one]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/already at/);
    expect(head()).toBe(shas.two);
  });

  test('stops on a failed chown before touching staging', () => {
    const r = helper([shas.two], {
      transform: (s) =>
        s.replace('find "$d" ! -user "$OWNER" -print -quit', 'echo forced').replace(/chown -R "\$OWNER:\$OWNER" "\$d"/, 'false'),
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/chown failed/);
    expect(head()).toBe(shas.one);
  });

  test('fast-forwards to exactly the given SHA, not the newer tip, and deploys', () => {
    const r = helper([shas.two]);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Step 2 completed successfully/);
    expect(r.stdout).toMatch(/web root now references: assets\/main-ABC\.js/);
    expect(head()).toBe(shas.two);
  });
});
