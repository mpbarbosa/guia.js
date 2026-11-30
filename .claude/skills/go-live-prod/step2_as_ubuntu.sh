#!/bin/bash
#
# step2_as_ubuntu.sh — publish the staging checkout into the web root on the
# prod host NOW, instead of waiting for the git_sync cron. Runs ON the host, sent
# from the dev box through mpbarbosa_site's SSM runner (SSM sessions are root):
#
#   cd ~/Documents/GitHub/mpbarbosa_site && \
#     PROD_INSTANCE_ID=mi-08b81ea9a80eda757 AWS_PROFILE=mpb \
#     ./shell_scripts/run_on_prod_via_ssm.sh \
#     ~/Documents/GitHub/guia_js/.claude/skills/go-live-prod/step2_as_ubuntu.sh
#
# It does what the cron does, as ubuntu:
#   1. hands any root-owned backup dir under /var/www/mpbarbosa.com/.backups to
#      ubuntu. Step 2 keeps the newest 3 backups and `rm -rf`s the rest; one
#      root-owned dir makes that rm fail and step 2 abort BEFORE the rsync.
#      Root runs of step 2 leave such dirs behind (seen 2026-11-30 on host-c).
#   2. pulls the staging checkout as ubuntu (a root pull would leave root-owned
#      objects in .git that ubuntu's own pulls can no longer write);
#   3. runs devops/copa_2026/prod_deploy.sh, i.e. sync_to_staging.sh --step2,
#      as ubuntu. Never run step 2 as root: as root it also restarts nginx and
#      the unrelated busca_vagas_node_app.
set -u

OWNER=ubuntu
GH=/home/$OWNER/Documents/GitHub
BACKUPS=/var/www/mpbarbosa.com/.backups

echo "== host: $(hostname)  $(date -u '+%F %T') UTC"

if [ -d "$BACKUPS" ]; then
  for d in "$BACKUPS"/backup_*; do
    [ -d "$d" ] || continue
    if [ -n "$(find "$d" ! -user "$OWNER" -print -quit)" ]; then
      chown -R "$OWNER:$OWNER" "$d" && echo "chowned to $OWNER: $d"
    fi
  done
fi

echo "== pull staging as $OWNER"
sudo -u "$OWNER" -H git -C "$GH/mpbarbosa.com" pull --ff-only || exit 1
sudo -u "$OWNER" -H git -C "$GH/mpbarbosa.com" log --oneline -1

echo "== step 2 as $OWNER"
sudo -u "$OWNER" -H bash -lc "$GH/devops/copa_2026/prod_deploy.sh" 2>&1 \
  | sed 's/\x1b\[[0-9;]*m//g' | grep -vE '^\s*$' | tail -8
rc=${PIPESTATUS[0]}

echo "== web root now references: $(grep -oE 'assets/main-[A-Za-z0-9_-]+\.js' /var/www/mpbarbosa.com/guia_js/index.html)"
exit "$rc"
