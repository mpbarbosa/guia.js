/**
 * @jest-environment node
 */

// Drives every abort branch and the success path of scripts/issue-cert.sh
// against stub `dig` and `aws` binaries placed first on PATH. The stub aws
// records each call and answers from files in the sandbox, so the tests can
// check what the script sent to SSM and that it never reaches SSM after a
// failed DNS check. The success test also runs the SSM commands the script
// built under `sh`, with a stub `bash`, to prove the base64 round trip and the
// quoting of the domain.

import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { spawnSync } from 'child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(__dirname, '../../scripts/issue-cert.sh');

const childEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

const toolsPresent =
  spawnSync('bash', ['-c', 'command -v python3 && command -v base64'], { stdio: 'ignore', env: childEnv }).status === 0;
const describeIfTools = toolsPresent ? describe : describe.skip;

const DOMAIN = 'guia.mpbarbosa.com';
const IP = '54.232.65.219';
const INSTANCE = 'mi-08b81ea9a80eda757';

// dig: answers from $BOX/dig-A and $BOX/dig-AAAA.
const DIG_STUB = `#!/bin/sh
case "$*" in
  *" AAAA "*) cat "$BOX/dig-AAAA" 2>/dev/null ;;
  *) cat "$BOX/dig-A" 2>/dev/null ;;
esac
`;

// aws: logs argv (one call per line), then answers per subcommand.
//   describe-instance-information -> $BOX/describe.json
//   send-command                  -> CMD-1, and saves --parameters to $BOX/params.json
//   get-command-invocation --query Status -> next line of $BOX/statuses
//                                  ("MISSING" exits 255 like InvocationDoesNotExist)
//   get-command-invocation (full) -> $BOX/invocation.json
const AWS_STUB = `#!/bin/bash
echo "$*" >> "$BOX/aws.log"
args=("$@")
sub=""
for a in "$@"; do case "$a" in describe-instance-information|send-command|get-command-invocation) sub="$a";; esac; done
case "$sub" in
  describe-instance-information) cat "$BOX/describe.json" ;;
  send-command)
    for ((i=0; i<\${#args[@]}; i++)); do
      [ "\${args[$i]}" = --parameters ] && printf '%s' "\${args[$((i+1))]}" > "$BOX/params.json"
    done
    echo CMD-1 ;;
  get-command-invocation)
    if [[ " $* " == *" --query Status "* ]]; then
      n=$(cat "$BOX/poll" 2>/dev/null || echo 0); n=$((n+1)); echo "$n" > "$BOX/poll"
      s=$(sed -n "\${n}p" "$BOX/statuses"); [ -n "$s" ] || s=$(tail -n1 "$BOX/statuses")
      if [ "$s" = MISSING ]; then echo "InvocationDoesNotExist" >&2; exit 255; fi
      echo "$s"
    else
      cat "$BOX/invocation.json"
    fi ;;
  *) echo "unexpected aws call: $*" >&2; exit 99 ;;
esac
`;

describeIfTools('scripts/issue-cert.sh', () => {
  let box;
  let bin;

  const write = (name, content) => writeFileSync(path.join(box, name), content);
  const awsLog = () => (existsSync(path.join(box, 'aws.log')) ? readFileSync(path.join(box, 'aws.log'), 'utf8') : '');
  const run = (args = [], env = {}) =>
    spawnSync('bash', [SCRIPT, ...args], {
      cwd: box,
      encoding: 'utf8',
      env: {
        ...childEnv,
        BOX: box,
        PATH: `${bin}:${childEnv.PATH}`,
        AWS_PROFILE: 'test',
        SSM_POLL: '0',
        ...env,
      },
    });

  beforeEach(() => {
    box = mkdtempSync(path.join(os.tmpdir(), 'issue-cert-'));
    bin = path.join(box, 'bin');
    mkdirSync(bin);
    for (const [name, body] of [['dig', DIG_STUB], ['aws', AWS_STUB]]) {
      writeFileSync(path.join(bin, name), body);
      chmodSync(path.join(bin, name), 0o755);
    }
    // Defaults: the happy path.
    write('dig-A', `${IP}\n`);
    write('dig-AAAA', '');
    write('describe.json', JSON.stringify({ InstanceInformationList: [{ InstanceId: INSTANCE, PingStatus: 'Online' }] }));
    write('statuses', 'MISSING\nInProgress\nSuccess\n');
    write(
      'invocation.json',
      JSON.stringify({ Status: 'Success', ResponseCode: 0, StandardOutputContent: 'REMOTE-OUT', StandardErrorContent: '' }),
    );
  });

  afterEach(() => rmSync(box, { recursive: true, force: true }));

  test('rejects an unknown option with exit 2', () => {
    const r = run(['--bogus']);
    expect(r.status).toBe(2);
    expect(awsLog()).toBe('');
  });

  test('aborts before SSM when the A record points elsewhere', () => {
    write('dig-A', '18.229.20.196\n');
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/resolves to '18\.229\.20\.196', expected '54\.232\.65\.219'/);
    expect(awsLog()).toBe('');
  });

  test('aborts before SSM when there is no A record', () => {
    write('dig-A', '');
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/has no A record/);
    expect(awsLog()).toBe('');
  });

  test('aborts before SSM when an AAAA record exists', () => {
    write('dig-AAAA', '2600:1f1e::1\n');
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/has an AAAA record/);
    expect(awsLog()).toBe('');
  });

  test('aborts without sending when the instance is not visible to the profile', () => {
    write('describe.json', JSON.stringify({ InstanceInformationList: [] }));
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/is not a managed instance visible to profile 'test'/);
    expect(awsLog()).not.toMatch(/send-command/);
  });

  test('aborts without sending when the agent is not Online', () => {
    write('describe.json', JSON.stringify({ InstanceInformationList: [{ InstanceId: INSTANCE, PingStatus: 'ConnectionLost' }] }));
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/PingStatus 'ConnectionLost'/);
    expect(awsLog()).not.toMatch(/send-command/);
  });

  test('dry run: sends the certbot script to host-c, waits through a missing invocation, and passes', () => {
    const r = run(['--dry-run']);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/REMOTE-OUT/);
    expect(r.stdout).toMatch(/Dry run passed for guia\.mpbarbosa\.com/);
    const log = awsLog();
    expect(log).toMatch(new RegExp(`send-command --instance-ids ${INSTANCE} --document-name AWS-RunShellScript`));
    expect(log).toMatch(/--region sa-east-1/);
    expect(readFileSync(path.join(box, 'poll'), 'utf8').trim()).toBe('3');

    // Run the commands the script built, under sh, with a stub bash that
    // records its arguments and the script file it was handed.
    const params = JSON.parse(readFileSync(path.join(box, 'params.json'), 'utf8'));
    const rbin = path.join(box, 'rbin');
    mkdirSync(rbin);
    writeFileSync(
      path.join(rbin, 'bash'),
      `#!/bin/sh\ncp "$1" "$BOX/remote.sh"\nshift\nfor a in "$@"; do echo "$a"; done > "$BOX/remote.args"\nexit 7\n`,
    );
    chmodSync(path.join(rbin, 'bash'), 0o755);
    const sh = spawnSync('sh', ['-c', params.commands.join('\n')], {
      cwd: box,
      encoding: 'utf8',
      env: { ...childEnv, BOX: box, PATH: `${rbin}:${childEnv.PATH}` },
    });
    expect(sh.status).toBe(7); // the remote exit code survives the wrapper
    expect(readFileSync(path.join(box, 'remote.args'), 'utf8')).toBe(`${DOMAIN}\n1\n`);
    const remote = readFileSync(path.join(box, 'remote.sh'), 'utf8');
    expect(remote).toMatch(/args=\(certonly --nginx --non-interactive --cert-name "\$domain" -d "\$domain"\)/);
    expect(remote).not.toMatch(/\bsudo\b/);
  });

  test('quotes a hostile CERT_DOMAIN so it reaches the remote script as one argument', () => {
    const hostile = "x.example; touch $BOX/PWNED";
    const r = run(['--dry-run'], { CERT_DOMAIN: hostile });
    expect(r.status).toBe(0);
    const params = JSON.parse(readFileSync(path.join(box, 'params.json'), 'utf8'));
    const rbin = path.join(box, 'rbin');
    mkdirSync(rbin);
    writeFileSync(path.join(rbin, 'bash'), `#!/bin/sh\nshift\nfor a in "$@"; do echo "$a"; done > "$BOX/remote.args"\n`);
    chmodSync(path.join(rbin, 'bash'), 0o755);
    spawnSync('sh', ['-c', params.commands.join('\n')], {
      cwd: box,
      env: { ...childEnv, BOX: box, PATH: `${rbin}:${childEnv.PATH}` },
    });
    expect(existsSync(path.join(box, 'PWNED'))).toBe(false);
    expect(readFileSync(path.join(box, 'remote.args'), 'utf8')).toBe(`${hostile}\n1\n`);
  });

  test('a failed remote run fails the script and shows the remote stderr', () => {
    write('statuses', 'InProgress\nFailed\n');
    write(
      'invocation.json',
      JSON.stringify({ Status: 'Failed', ResponseCode: 1, StandardOutputContent: '', StandardErrorContent: 'nginx: [emerg] boom' }),
    );
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/nginx: \[emerg\] boom/);
    expect(r.stderr).toMatch(/status Failed, exit code 1/);
    expect(r.stdout).not.toMatch(/Certificate ready/);
  });

  test('gives up after SSM_TIMEOUT while the invocation stays InProgress', () => {
    write('statuses', 'InProgress\n');
    const r = run([], { SSM_TIMEOUT: '0' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/no result after 0s \(status InProgress\)/);
  });
});
