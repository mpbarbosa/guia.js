#!/bin/bash
#
# step2_as_ubuntu.sh — publish the staging checkout into the web root on the
# prod host NOW, instead of waiting for the git_sync cron. It runs ON the host.
# mpbarbosa_site's SSM runner reads this file from the dev box and ships its
# contents, so the local path below is the right one. SSM sessions are root:
#
#   cd ~/Documents/GitHub/mpbarbosa_site && \
#     PROD_INSTANCE_ID=mi-08b81ea9a80eda757 AWS_PROFILE=mpb \
#     ./shell_scripts/run_on_prod_via_ssm.sh \
#     ~/Documents/GitHub/guia_js/.claude/skills/go-live-prod/step2_as_ubuntu.sh <staging-sha>
#
#   <staging-sha>  the mpbarbosa.com commit stage A pushed. Required: the run
#                  aborts unless the staging checkout lands exactly on it, so
#                  a later push by someone else is never published by mistake.
#
# It does what the cron does, as ubuntu:
#   0. refuses to start while git_sync or step 2 is already running. The cron
#      takes no lock, so two step 2 runs could interleave on the web root.
#   1. hands any root-owned backup dir under /var/www/mpbarbosa.com/.backups to
#      ubuntu. Step 2 keeps the newest 3 backups and `rm -rf`s the rest; one
#      root-owned dir makes that rm fail and step 2 abort BEFORE the rsync.
#      Root runs of step 2 leave such dirs behind (seen 2026-11-30 on host-c).
#   2. checks that the staging checkout is clean, then pulls it as ubuntu. A root
#      pull would leave root-owned objects in .git that ubuntu's own pulls
#      can no longer write.
#   3. runs devops/copa_2026/prod_deploy.sh, i.e. sync_to_staging.sh --step2,
#      as ubuntu. Never run step 2 as root: as root it also restarts nginx and
#      the unrelated busca_vagas_node_app.
set -u

EXPECTED_SHA="${1:-}"
OWNER=ubuntu
GH=/home/$OWNER/Documents/GitHub
STAGING=$GH/mpbarbosa.com
BACKUPS=/var/www/mpbarbosa.com/.backups

die() { echo "ERROR: $*" >&2; exit 1; }
as_owner() { sudo -u "$OWNER" -H "$@"; }

[ -n "$EXPECTED_SHA" ] || die "usage: step2_as_ubuntu.sh <staging-sha> (the SHA stage A pushed)"

echo "== host: $(hostname)  $(date -u '+%F %T') UTC"

# Only a shell executing one of the scripts counts, not any process whose
# command line merely mentions a name (a `tail -f`, an editor, an SSM wrapper).
running="$(pgrep -af '^(/usr)?/bin/(ba)?sh( -c)? [^ ]*(git_sync|sync_to_staging|copa_2026/prod_deploy)\.sh' || true)"
[ -z "$running" ] || die "a deploy is already running; retry after it ends:
$running"

if [ -d "$BACKUPS" ]; then
  for d in "$BACKUPS"/backup_*; do
    [ -d "$d" ] || continue
    if [ -n "$(find "$d" ! -user "$OWNER" -print -quit)" ]; then
      chown -R "$OWNER:$OWNER" "$d" || die "chown failed on $d"
      echo "chowned to $OWNER: $d"
    fi
  done
fi

dirty="$(as_owner git -C "$STAGING" status --porcelain)"
[ -z "$dirty" ] || die "staging checkout has local changes; step 2 would publish them:
$dirty"

echo "== pull staging as $OWNER"
as_owner git -C "$STAGING" pull --ff-only || die "git pull failed"
head="$(as_owner git -C "$STAGING" rev-parse HEAD)"
case "$head" in
  "$EXPECTED_SHA"*) as_owner git -C "$STAGING" log --oneline -1 ;;
  *) die "staging is at ${head:0:7}, not $EXPECTED_SHA; another push landed. Re-check what to publish." ;;
esac

echo "== step 2 as $OWNER"
as_owner bash -lc "$GH/devops/copa_2026/prod_deploy.sh" 2>&1 \
  | sed 's/\x1b\[[0-9;]*m//g' | grep -vE '^\s*$' | tail -8
rc=${PIPESTATUS[0]}

echo "== web root now references: $(grep -oE 'assets/main-[A-Za-z0-9_-]+\.js' /var/www/mpbarbosa.com/guia_js/index.html)"
exit "$rc"
