#!/usr/bin/env bash
# =============================================================================
# issue-cert.sh — Issue the Let's Encrypt certificate for guia.mpbarbosa.com
#                 on the prod web server, over AWS SSM, from a workstation.
# =============================================================================
#
# Runs `certbot certonly --nginx` on the prod host. It only obtains the
# certificate: nginx is not reconfigured, so the existing vhosts and the
# www.mpbarbosa.com certificate are left alone. The guia.mpbarbosa.com vhost
# that uses the new certificate is a separate step.
#
# Why SSM and not SSH: host-c's authorized_keys holds only the Lightsail
# default key, not web_server.ppk, and port 22 is not open to every
# workstation. SSM needs no key and no inbound port (the agent dials out),
# which is how go-live-prod reaches host-c too. SSM commands run as root.
#
# Order of checks (each one stops the script before the next):
#   1. DNS     — the domain's A record, asked of Cloudflare's authoritative
#                name server, must equal the prod host IP. Without it the
#                HTTP-01 challenge cannot reach the server.
#   2. SSM     — the managed instance must report PingStatus Online to the
#                AWS profile in use. An empty answer usually means the wrong
#                profile or an expired `aws login` session.
#   3. certbot — `nginx -t`, then `certbot certonly --nginx`, then the
#                certificate details and a renewal dry run.
#
# Idempotent: `--keep-until-expiring` makes a re-run a no-op while the
# certificate is valid.
#
# Usage:
#   AWS_PROFILE=mpb ./scripts/issue-cert.sh             # issue the real certificate
#   AWS_PROFILE=mpb ./scripts/issue-cert.sh --dry-run   # test against Let's Encrypt staging
#   ./scripts/issue-cert.sh --help
#
# Environment overrides:
#   PROD_INSTANCE_ID  SSM managed instance       (default: mi-08b81ea9a80eda757, host-c)
#   AWS_REGION        Region of the instance     (default: sa-east-1)
#   AWS_PROFILE       Read by the aws CLI itself; needs ssm:SendCommand
#   EXPECTED_IP       IP the domain must resolve to  (default: 54.232.65.219)
#   CERT_DOMAIN       Domain to certify          (default: guia.mpbarbosa.com)
#   AUTH_NS           Authoritative name server  (default: dina.ns.cloudflare.com)
#   SSM_TIMEOUT       Seconds to wait for the remote run (default: 300)
#   SSM_POLL          Seconds between status polls       (default: 5)
#
# Requires: aws CLI v2, python3, dig.
#
# Exit codes:
#   0  Certificate issued (or already valid) and verified.
#   1  A check or a remote step failed.
#   2  Bad command-line usage.
#
# See also: docs/infrastructure/DEPLOYMENT.md, .claude/skills/go-live-prod/SKILL.md

set -euo pipefail

PROD_INSTANCE_ID="${PROD_INSTANCE_ID:-mi-08b81ea9a80eda757}"
AWS_REGION="${AWS_REGION:-sa-east-1}"
EXPECTED_IP="${EXPECTED_IP:-54.232.65.219}"
CERT_DOMAIN="${CERT_DOMAIN:-guia.mpbarbosa.com}"
AUTH_NS="${AUTH_NS:-dina.ns.cloudflare.com}"
SSM_TIMEOUT="${SSM_TIMEOUT:-300}"
SSM_POLL="${SSM_POLL:-5}"
DRY_RUN=0

die() {
    echo "Error: $*" >&2
    exit 1
}

show_help() {
    sed -n '2,/^# See also/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
    case "$1" in
        --dry-run) DRY_RUN=1 ;;
        -h|--help) show_help; exit 0 ;;
        *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
    esac
    shift
done

command -v dig >/dev/null 2>&1 || die "dig is required (package dnsutils / bind-utils)."
command -v aws >/dev/null 2>&1 || die "the aws CLI is required."
command -v python3 >/dev/null 2>&1 || die "python3 is required."

AWS=(aws --region "$AWS_REGION")

# ---------------------------------------------------------------------------
# 1. DNS
# ---------------------------------------------------------------------------
echo "==> [1/3] DNS: $CERT_DOMAIN at $AUTH_NS"
resolved="$(dig +short A "$CERT_DOMAIN" "@$AUTH_NS" | tr '\n' ' ' | sed 's/ $//')"
if [ -z "$resolved" ]; then
    die "$CERT_DOMAIN has no A record at $AUTH_NS (NXDOMAIN). Create 'A ${CERT_DOMAIN%%.*} -> $EXPECTED_IP' (DNS only) in Cloudflare first."
fi
if [ "$resolved" != "$EXPECTED_IP" ]; then
    die "$CERT_DOMAIN resolves to '$resolved', expected '$EXPECTED_IP'. If the Cloudflare proxy (orange cloud) is on, switch the record to DNS only."
fi
echo "    $CERT_DOMAIN -> $resolved"
# Let's Encrypt prefers IPv6 when an AAAA record exists. The prod host has no
# IPv6 address in DNS, so any AAAA record here would send HTTP-01 elsewhere.
resolved6="$(dig +short AAAA "$CERT_DOMAIN" "@$AUTH_NS" | tr '\n' ' ' | sed 's/ $//')"
if [ -n "$resolved6" ]; then
    die "$CERT_DOMAIN has an AAAA record ($resolved6), but the prod host is only reachable over IPv4. Remove the AAAA record in Cloudflare before issuing: Let's Encrypt prefers IPv6 and the HTTP-01 challenge would go there."
fi

# ---------------------------------------------------------------------------
# 2. SSM
# ---------------------------------------------------------------------------
echo "==> [2/3] SSM: $PROD_INSTANCE_ID in $AWS_REGION (profile: ${AWS_PROFILE:-default})"
# JSON, not --output text: a text scalar comes back once per page, so a
# filtered query can print "None" lines around the real answer.
info_json="$("${AWS[@]}" ssm describe-instance-information \
    --filters "Key=InstanceIds,Values=$PROD_INSTANCE_ID" --output json)" \
    || die "describe-instance-information failed (see above). If the session expired, run: aws login --profile ${AWS_PROFILE:-mpb}"
ping="$(printf '%s' "$info_json" | python3 -c '
import json, sys
rows = json.load(sys.stdin).get("InstanceInformationList", [])
print(rows[0].get("PingStatus", "") if rows else "")
')"
case "$ping" in
    Online) echo "    $PROD_INSTANCE_ID is Online" ;;
    "") die "$PROD_INSTANCE_ID is not a managed instance visible to profile '${AWS_PROFILE:-default}' in $AWS_REGION. Check AWS_PROFILE and PROD_INSTANCE_ID." ;;
    *) die "$PROD_INSTANCE_ID has PingStatus '$ping': the SSM agent on the host is not answering." ;;
esac

# ---------------------------------------------------------------------------
# 3. certbot (runs on the prod host as root; arguments are $1 and $2)
# ---------------------------------------------------------------------------
REMOTE_SCRIPT="$(cat <<'REMOTE'
set -euo pipefail
domain="$1"
dry_run="$2"

[ "$(id -u)" -eq 0 ] || { echo "Error: expected to run as root under SSM." >&2; exit 1; }
command -v certbot >/dev/null 2>&1 || { echo "Error: certbot is not installed on $(hostname)." >&2; exit 1; }

echo "    nginx -t"
nginx -t

args=(certonly --nginx --non-interactive --cert-name "$domain" -d "$domain")
# --keep-until-expiring would make a dry run a no-op once the certificate
# exists, so only the real run gets it (to stay idempotent).
if [ "$dry_run" = "1" ]; then
    args+=(--dry-run)
else
    args+=(--keep-until-expiring)
fi
echo "    certbot ${args[*]}"
certbot "${args[@]}"

if [ "$dry_run" = "1" ]; then
    echo "    dry run finished: no certificate was saved."
    exit 0
fi

echo "    certificate:"
certbot certificates --cert-name "$domain" | grep -E 'Certificate Name|Domains|Expiry|Certificate Path'
test -s "/etc/letsencrypt/live/$domain/fullchain.pem" || { echo "Error: fullchain.pem missing for $domain." >&2; exit 1; }

echo "    renewal dry run:"
certbot renew --dry-run --no-random-sleep-on-renew --cert-name "$domain" 2>&1 | tail -n 3

echo "    renewal timer:"
systemctl list-timers --all 2>/dev/null | grep -i certbot || echo "    (no systemd certbot timer listed; check snap.certbot.renew.timer or cron)"
REMOTE
)"

mode_label=""
[ "$DRY_RUN" -eq 1 ] && mode_label=" (dry run against the Let's Encrypt staging CA)"
echo "==> [3/3] certbot on $PROD_INSTANCE_ID$mode_label"

# AWS-RunShellScript runs its commands under sh, so the bash script travels
# base64-encoded and is run by bash from a temp file. Python builds the JSON so
# no quoting in the script or the domain can break the payload.
params_json="$(REMOTE_SCRIPT="$REMOTE_SCRIPT" python3 - "$CERT_DOMAIN" "$DRY_RUN" <<'PY'
import base64, json, os, shlex, sys
domain, dry_run = sys.argv[1], sys.argv[2]
blob = base64.b64encode(os.environ["REMOTE_SCRIPT"].encode()).decode()
commands = [
    'f="$(mktemp)"',
    f'echo {blob} | base64 -d > "$f"',
    f'bash "$f" {shlex.quote(domain)} {shlex.quote(dry_run)}; rc=$?',
    'rm -f "$f"',
    'exit "$rc"',
]
json.dump({"commands": commands, "executionTimeout": ["600"]}, sys.stdout)
PY
)"

command_id="$("${AWS[@]}" ssm send-command \
    --instance-ids "$PROD_INSTANCE_ID" \
    --document-name AWS-RunShellScript \
    --comment "issue-cert $CERT_DOMAIN dry_run=$DRY_RUN" \
    --parameters "$params_json" \
    --query Command.CommandId --output text)" \
    || die "send-command failed (see above). The profile needs ssm:SendCommand on $PROD_INSTANCE_ID."
echo "    command $command_id"

deadline=$((SECONDS + SSM_TIMEOUT))
status=Pending
while :; do
    # Right after send-command the invocation may not exist yet; treat that as Pending.
    status="$("${AWS[@]}" ssm get-command-invocation --command-id "$command_id" \
        --instance-id "$PROD_INSTANCE_ID" --query Status --output text 2>/dev/null || echo Pending)"
    case "$status" in
        Pending|InProgress|Delayed) ;;
        *) break ;;
    esac
    [ "$SECONDS" -lt "$deadline" ] \
        || die "no result after ${SSM_TIMEOUT}s (status $status). Check: aws ssm get-command-invocation --command-id $command_id --instance-id $PROD_INSTANCE_ID"
    sleep "$SSM_POLL"
done

invocation="$("${AWS[@]}" ssm get-command-invocation --command-id "$command_id" \
    --instance-id "$PROD_INSTANCE_ID" --output json)"
# Print the remote stdout and stderr, and exit with the remote exit code.
rc=0
printf '%s' "$invocation" | python3 -c '
import json, sys
inv = json.load(sys.stdin)
for key, stream in (("StandardOutputContent", sys.stdout), ("StandardErrorContent", sys.stderr)):
    text = inv.get(key, "")
    if text:
        stream.write(text if text.endswith("\n") else text + "\n")
        stream.flush()  # stdout is block-buffered in a pipe; keep stdout before stderr
code = inv.get("ResponseCode", -1)
sys.exit(code if 0 <= code <= 255 else 1)
' || rc=$?

if [ "$status" != Success ] || [ "$rc" -ne 0 ]; then
    die "remote run ended with status $status, exit code $rc (command $command_id)."
fi

echo ""
if [ "$DRY_RUN" -eq 1 ]; then
    echo "✓ Dry run passed for $CERT_DOMAIN. Re-run without --dry-run to issue the certificate."
else
    echo "✓ Certificate ready: /etc/letsencrypt/live/$CERT_DOMAIN/ on $PROD_INSTANCE_ID"
    echo "  Next: the nginx vhost for $CERT_DOMAIN."
fi
