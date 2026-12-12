---
name: go-live-prod
description: >
  Deploy the current guia_js main-branch release LIVE to production at
  https://guia.mpbarbosa.com/. Two stages: publish the built dist/ into the
  mpbarbosa.com staging repo from the dev box (npm run deploy), then the prod
  host (Lightsail host-c) copies the staging repo into /var/www/mpbarbosa.com,
  on its own git_sync cron within 10 minutes or right away over SSM. Use when
  the user asks to "deploy guia_js to prod",
  "go live", "ship it", or "release to production" — the step BEYOND the release
  pipeline's publish, which only stages and never updates the running site.
---

## Overview

guia_js is a **static Vite SPA** (no server, no systemd, no /api/health). Going
live is a **two-stage, three-repo** flow, and there is **no CI auto-deploy**. A
push to the `mpbarbosa.com` repo only *stages*; the live site changes only when
stage B runs **on the prod host**. The host's `git_sync` cron runs stage B by
itself after every staging push, so stage B is usually "wait, then verify".

- **guia_js** — builds `dist/` and publishes it into the staging repo.
- **mpbarbosa.com** — a git-versioned **staging** repo aggregating every
  project's built assets under a subtree (`guia_js/`, `agora_na_copa_2026/`, …).
- **mpbarbosa_site** — owns the production deploy scripts that rsync the staging
  repo into the live nginx root `/var/www/mpbarbosa.com`.

> **Authorization gate.** Stages A–B are outward-facing production actions. The
> auto-mode permission classifier **will block** `npm run deploy` and every
> command sent to the prod host (SSM or SSH) unless the user has **explicitly**
> authorized a production deploy in this session. Get that explicit "yes, deploy
> to prod" first. If the classifier still blocks a command, **stop and ask the
> user to approve it** (or run it themselves) — never work around the denial.

## Facts about this deployment

- **Live URL:** `https://guia.mpbarbosa.com/`. The `guia.mpbarbosa.com` nginx
  vhost has `root /var/www/mpbarbosa.com/guia_js`, so the staging subtree and
  both deploy stages are unchanged: only the public host differs. The old
  `https://mpbarbosa.com/guia_js/` URL answers a path-preserving 301 to the
  subdomain.
- **Prod host:** Lightsail `host-c`, static IP `54.232.65.219`, SSM managed
  instance **`mi-08b81ea9a80eda757`**, since the cutover of 2026-11-30 ~14:50Z
  (`devops/fleet/phase3/LIGHTSAIL_MIGRATION.md`). Every name, `guia.` included,
  resolves there. It is the same box as agora and brasileirao, so a command
  there affects all of them.
- **Reach it over SSM**, not SSH: `mpbarbosa_site/shell_scripts/run_on_prod_via_ssm.sh`
  with `PROD_INSTANCE_ID=mi-08b81ea9a80eda757 AWS_PROFILE=mpb`. The runner has
  defaulted to host-c since mpbarbosa/mpbarbosa_site#86 (2026-12-01); passing
  `PROD_INSTANCE_ID` anyway keeps the target explicit in the transcript.
  SSM commands run **as root**; anything that writes the web root or the
  checkouts must drop to `ubuntu` (see stage B). SSH is not set up for this flow:
  host-c's `authorized_keys` holds only the Lightsail default key, not
  `web_server.ppk`. Port 22 is open to the owner's IP and, until Host A's
  decommission on 2026-12-07, to `18.229.20.196` (the migration copy).
  `scripts/issue-cert.sh` also goes over SSM.
- **Old host `18.229.20.196` (EC2 `i-0ca13c62d0d9d0d00`, "Host A") is retired.**
  It is out of DNS, its `git_sync` cron is commented out (`#HOST-A-POST-CUTOVER#`),
  and it is due to be stopped on 2026-12-02. Do not deploy there: nothing it
  serves is reachable.
- **Stage B runs as `ubuntu`:** `/var/www/mpbarbosa.com` and the checkouts under
  `~ubuntu/Documents/GitHub/` are owned by it, and the cron runs as it.
- **No version guard.** Unlike agora's `go-live`, stage B is a plain rsync — it
  always overwrites, no strict "payload > live" check. A version bump is therefore
  **not required to roll out**, but you should still bump so the live `<meta
  name="version">` and `check-version-consistency` reflect the release.
- **The dev box is not the prod host** (`/var/www/mpbarbosa.com` does not exist
  locally). Stage B runs on host-c.
- **`scripts/deploy.sh` refuses a dirty tree** — both the guia_js worktree and the
  sibling `mpbarbosa.com` checkout must be clean.
- **A git worktree of guia_js works as the deploy source** (e.g. a clean worktree on
  `origin/main` when the main checkout is busy). `vite.config.js` finds
  `paraty_geoservices`/`catas_altas_speech` next to the main checkout via
  `jest.siblings.js` (override with `GUIA_SIBLINGS_DIR`), and
  `deploy-preflight.sh` refuses a bundle that still imports them from jsDelivr.

## Stage 0 — Preconditions

```bash
guia=~/Documents/GitHub/guia_js
mpb=~/Documents/GitHub/mpbarbosa.com
node -p "require('$guia/package.json').version"          # release version
git -C "$guia" status -sb | head -1; git -C "$guia" status --porcelain   # on main, clean
git -C "$mpb"  status -sb | head -1; git -C "$mpb"  status --porcelain   # clean, has upstream
curl -fsS --max-time 15 https://guia.mpbarbosa.com/index.html \
  | grep -oE '<meta name="version" content="[^"]*"'      # current LIVE version
```

If the version wasn't bumped for this release, bump it first and make
`check-version-consistency` pass — the bump must touch **all** of: `package.json`,
`src/config/defaults.ts` (`APP_VERSION` — clear `prerelease` for a stable release
and keep `toString()` suffix-free when empty), `README.md` line 7,
`.workflow-config.yaml`, and the `src/index.html` `<meta name="version">`. Verify
with `./.github/scripts/check-version-consistency.sh` (exit 0), then commit + push
`main`.

## Stage A — Publish to staging (dev box)

**Requires explicit authorization** (see gate). Runs preflight (build + validate
`dist/`) → rsyncs `dist/` into `mpbarbosa.com/guia_js/` → commits + pushes staging:

```bash
cd ~/Documents/GitHub/guia_js && npm run deploy
```

Ends with `✓ Deployment complete.` and a `mpbarbosa.com` push line
(`<old>..<new>  main -> main`). Note that new SHA and the push time: stage B
must land exactly that SHA.

## Stage B — Go live on the prod host

The web root is written only by `sync_to_staging.sh --step2`. host-c's `ubuntu`
crontab runs `devops/scripts/git_sync.sh` at every 10th minute. When its pull
advances the staging checkout, it runs `devops/copa_2026/prod_deploy.sh`, which
runs step 2 as `ubuntu`. Usually you only have to wait.

**B1. Wait for the cron.** Poll the live site (see Verify) until it serves the
new `main-<hash>.js`, for up to two cron ticks after the push (~20 min).

**B2. If it has not landed, ask the host why** (read-only; compares GitHub, the
staging checkout and the web root, and greps the cron log for this deploy):

```bash
cd ~/Documents/GitHub/mpbarbosa_site && \
  PROD_INSTANCE_ID=mi-08b81ea9a80eda757 AWS_PROFILE=mpb \
  ./shell_scripts/run_on_prod_via_ssm.sh shell_scripts/check_prod_deploy.sh
```

- `staging clone` still behind GitHub: the cron has not run, or it skipped a
  dirty checkout. Read its `git_sync.log` lines.
- staging at the new SHA, web root behind, and `sync_to_staging failed` in the
  log: step 2 aborted. The cron **will not retry** until the next staging push,
  because it deploys only on a pull that advanced. The known cause is a
  root-owned dir under `/var/www/mpbarbosa.com/.backups`, listed under "Not
  owned by ubuntu". Step 2 keeps the newest 3 backups and `rm -rf`s the rest,
  and that `rm` fails on root's files.

**B3. Publish now** (authorization required). Run the cron's own step 2 as
`ubuntu`. Root-owned backup dirs are handed to `ubuntu` first, so the rotation
can delete them. Pass the **full** staging SHA stage A pushed. An abbreviated
one is refused:

```bash
sha=$(git -C ~/Documents/GitHub/mpbarbosa.com rev-parse HEAD)   # right after stage A
cd ~/Documents/GitHub/mpbarbosa_site && \
  PROD_INSTANCE_ID=mi-08b81ea9a80eda757 AWS_PROFILE=mpb \
  ./shell_scripts/run_on_prod_via_ssm.sh \
  ~/Documents/GitHub/guia_js/.claude/skills/go-live-prod/step2_as_ubuntu.sh "$sha"
```

The path is on the dev box: the SSM runner reads the file and ships its contents
to the host, so the helper does not need to exist there. The helper fetches,
then fast-forwards the staging checkout to exactly `<staging-sha>`, never to a
newer tip. It aborts without deploying, and without moving the checkout, when:

- the SHA is missing or not 40 hex characters;
- another run of the helper holds its lock (`/run/lock/mpbarbosa-step2.lock`);
- `git_sync` or step 2 is already running;
- a backup dir cannot be handed to `ubuntu`;
- the staging checkout has local changes;
- the SHA is not on the staging branch, or the checkout is already past it,
  meaning someone else's push or the cron got there first.

The cron takes no lock, so the `git_sync` check only covers a tick already
running when the helper starts. Do not run B3 in the minute a tick starts (the
minutes ending in 0). `__tests__/skills/step2_as_ubuntu.test.js` drives every
one of these branches against stubs.

Expect `✓ Step 2 completed successfully!` and `web root now references:
assets/main-<hash>.js` with stage A's hash. **Prefer this helper over
`mpbarbosa_site/shell_scripts/prod_deploy.sh`.** Since mpbarbosa/mpbarbosa_site#86
that script also targets host-c and runs step 2 as the web root's owner, but it
pulls and publishes whatever the staging branch's HEAD is, with none of the SHA,
lock or overlap checks above.

## Verify

```bash
curl -fsS --max-time 15 https://guia.mpbarbosa.com/index.html \
  | grep -oE '<meta name="version" content="[^"]*"|assets/main-[A-Za-z0-9_-]+\.js'
# The critical asset must be 200 (DEPLOYMENT.md gotchas):
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" \
  https://guia.mpbarbosa.com/assets/main-<HASH>.js
# Old path: a path-preserving 301 to the subdomain:
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" \
  https://mpbarbosa.com/guia_js/index.html   # 301 https://guia.mpbarbosa.com/index.html
# The answer came from host-c, not a stale resolver:
dig +short guia.mpbarbosa.com                # 54.232.65.219
```

The live `<meta name="version">` must equal the release version **and** the served
`main-<hash>.js` must equal the hash stage A just built (proves new code, not a
cache).

## What to report when done

```
✓ Stage A   Published dist/ → mpbarbosa.com/guia_js, pushed staging (<old>..<new>)
✓ Stage B   host-c step 2 (cron at HH:MM, or step2_as_ubuntu.sh over SSM) → /var/www/mpbarbosa.com
✓ Verified  https://guia.mpbarbosa.com/ → 200, meta version X.Y.Z, serving main-<hash>.js
✓ Sanity    new JS bundle 200
```

## Safety rules

- **Explicit authorization first**; if the classifier blocks a command, stop and
  ask — never work around the denial.
- **Both worktrees clean** (`deploy.sh` enforces this).
- **Never build on the prod host** — stage B is build-free (rsync only).
- **Never run step 2 as root.** SSM sessions are root, so drop to `ubuntu`
  (`step2_as_ubuntu.sh` does).
- **Verify the live meta version AND the served asset hash** before declaring
  success — an unchanged hash means a cache/skip, not a rollout.
- Don't force-push; report the failing step marker (`==> [N/5]` for deploy.sh, or
  the host's `sync_to_staging failed`/`Step 2` line) rather than retrying silently.
