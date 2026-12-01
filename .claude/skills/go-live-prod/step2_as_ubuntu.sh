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
#   <staging-sha>  the FULL 40-character mpbarbosa.com commit that stage A
#                  pushed (git -C ~/Documents/GitHub/mpbarbosa.com rev-parse HEAD).
#                  The staging checkout is fast-forwarded to exactly that commit,
#                  never past it, so a later push by someone else is not published.
#
# It does what the cron does, as ubuntu, and deploys nothing when a check fails:
#   0. takes an exclusive lock for the whole run, so two runs of this helper
#      never overlap, and refuses to start while git_sync or step 2 is running.
#      The cron itself takes no lock, so that second check is a best effort:
#      a cron tick that starts after it can still overlap. Avoid the minutes
#      ending in 0. A shared lock belongs in devops/scripts/git_sync.sh.
#   1. hands any root-owned backup dir under /var/www/mpbarbosa.com/.backups to
#      ubuntu. Step 2 keeps the newest 3 backups and `rm -rf`s the rest; one
#      root-owned dir makes that rm fail and step 2 abort BEFORE the rsync.
#      Root runs of step 2 leave such dirs behind. The ones found on host-c
#      on 2026-11-30 came from Host A, carried over by the migration rsync,
#      which preserves owners.
#   2. checks that the staging checkout is clean, fetches as ubuntu, and checks
#      that <staging-sha> is on the remote branch and not behind the checkout.
#      Only then does it move the checkout (merge --ff-only <staging-sha>), so a
#      rejected run leaves the checkout where it was and the cron still deploys
#      the next pull. A root fetch would leave root-owned objects in .git.
#   3. runs devops/copa_2026/prod_deploy.sh, i.e. sync_to_staging.sh --step2,
#      as ubuntu. Never run step 2 as root: as root it also restarts nginx and
#      the unrelated busca_vagas_node_app.
set -u

EXPECTED_SHA="${1:-}"
OWNER=ubuntu
GH=/home/$OWNER/Documents/GitHub
STAGING=$GH/mpbarbosa.com
BACKUPS=/var/www/mpbarbosa.com/.backups
WEB_INDEX=/var/www/mpbarbosa.com/guia_js/index.html
LOCK=/run/lock/mpbarbosa-step2.lock

die() { echo "ERROR: $*" >&2; exit 1; }
as_owner() { sudo -u "$OWNER" -H "$@"; }

[[ "$EXPECTED_SHA" =~ ^[0-9a-f]{40}$ ]] \
  || die "usage: step2_as_ubuntu.sh <staging-sha>, the full 40-character SHA stage A pushed"

echo "== host: $(hostname)  $(date -u '+%F %T') UTC"

exec 9>"$LOCK" || die "cannot open lock $LOCK"
flock -n 9 || die "another step2_as_ubuntu.sh run holds $LOCK"

# Only a shell executing one of the scripts counts, not any process whose
# command line merely mentions a name (a `tail -f`, an editor, an SSM wrapper).
running="$(pgrep -af '^(/usr)?/bin/(ba)?sh( -[a-z]+)* [^ ]*(git_sync|sync_to_staging|copa_2026/prod_deploy)\.sh' || true)"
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

echo "== fetch staging as $OWNER"
as_owner git -C "$STAGING" fetch --quiet || die "git fetch failed"
as_owner git -C "$STAGING" cat-file -e "$EXPECTED_SHA^{commit}" 2>/dev/null \
  || die "$EXPECTED_SHA is not in the staging repo; was stage A pushed?"
as_owner git -C "$STAGING" merge-base --is-ancestor "$EXPECTED_SHA" '@{upstream}' \
  || die "$EXPECTED_SHA is not on the staging branch"
as_owner git -C "$STAGING" merge-base --is-ancestor HEAD "$EXPECTED_SHA" \
  || die "staging is already at $(as_owner git -C "$STAGING" rev-parse --short HEAD), past or beside $EXPECTED_SHA; re-check what to publish"
as_owner git -C "$STAGING" merge --ff-only --quiet "$EXPECTED_SHA" || die "fast-forward to $EXPECTED_SHA failed"
[ "$(as_owner git -C "$STAGING" rev-parse HEAD)" = "$EXPECTED_SHA" ] || die "staging HEAD is not $EXPECTED_SHA"
as_owner git -C "$STAGING" log --oneline -1

echo "== step 2 as $OWNER"
as_owner bash -lc "$GH/devops/copa_2026/prod_deploy.sh" 2>&1 \
  | sed 's/\x1b\[[0-9;]*m//g' | grep -vE '^\s*$' | tail -8
rc=${PIPESTATUS[0]}

echo "== web root now references: $(grep -oE 'assets/main-[A-Za-z0-9_-]+\.js' "$WEB_INDEX")"
exit "$rc"
