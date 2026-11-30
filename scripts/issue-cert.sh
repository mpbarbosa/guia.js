#!/usr/bin/env bash
# =============================================================================
# issue-cert.sh — Issue the Let's Encrypt certificate for guia.mpbarbosa.com
#                 on the prod web server, over SSH, from a workstation.
# =============================================================================
#
# Runs `certbot certonly --nginx` on the prod host. It only obtains the
# certificate: nginx is not reconfigured, so the existing vhosts and the
# www.mpbarbosa.com certificate are left alone. The guia.mpbarbosa.com vhost
# that uses the new certificate is a separate step.
#
# Order of checks (each one stops the script before the next):
#   1. DNS     — the domain's A record, asked of Cloudflare's authoritative
#                name server, must equal the prod host IP. Without it the
#                HTTP-01 challenge cannot reach the server.
#   2. SSH     — a no-op remote command must succeed within the timeout. A
#                timeout almost always means the Lightsail firewall of host-c does not
#                allow port 22 from this machine's public IP. The probe runs in
#                batch mode, so it also fails until host-c's host key is
#                trusted here and its authorized_keys holds the key used. Neither
#                was set up when the defaults moved to host-c (2026-11-30):
#                compare the fingerprint with the Lightsail console before
#                accepting it once interactively.
#   3. certbot — `nginx -t`, then `certbot certonly --nginx`, then the
#                certificate details and a renewal dry run.
#
# Idempotent: `--keep-until-expiring` makes a re-run a no-op while the
# certificate is valid.
#
# Usage:
#   ./scripts/issue-cert.sh                # issue the real certificate
#   ./scripts/issue-cert.sh --dry-run      # test against Let's Encrypt staging
#   ./scripts/issue-cert.sh --help
#
# Environment overrides:
#   PROD_HOST     SSH target                     (default: ubuntu@54.232.65.219)
#   EXPECTED_IP   IP the domain must resolve to  (default: 54.232.65.219)
#   CERT_DOMAIN   Domain to certify              (default: guia.mpbarbosa.com)
#   AUTH_NS       Authoritative name server      (default: dina.ns.cloudflare.com)
#   SSH_KEY_PPK   PuTTY key; used with plink when plink is installed
#                                                (default: ~/Downloads/web_server.ppk)
#   SSH_KEY       OpenSSH key for ssh -i, used when plink/PPK are unavailable
#   SSH_TIMEOUT   Seconds allowed for the SSH reachability probe (default: 20)
#
# Exit codes:
#   0  Certificate issued (or already valid) and verified.
#   1  A check or a remote step failed.
#   2  Bad command-line usage.
#
# See also: docs/infrastructure/DEPLOYMENT.md, .claude/skills/go-live-prod/SKILL.md

set -euo pipefail

PROD_HOST="${PROD_HOST:-ubuntu@54.232.65.219}"
EXPECTED_IP="${EXPECTED_IP:-54.232.65.219}"
CERT_DOMAIN="${CERT_DOMAIN:-guia.mpbarbosa.com}"
AUTH_NS="${AUTH_NS:-dina.ns.cloudflare.com}"
SSH_KEY_PPK="${SSH_KEY_PPK:-$HOME/Downloads/web_server.ppk}"
SSH_KEY="${SSH_KEY:-}"
SSH_TIMEOUT="${SSH_TIMEOUT:-20}"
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

# ---------------------------------------------------------------------------
# Remote command runner: plink with the PPK when available, else OpenSSH.
# ---------------------------------------------------------------------------
REMOTE_CMD=()
if command -v plink >/dev/null 2>&1 && [ -f "$SSH_KEY_PPK" ]; then
    REMOTE_CMD=(plink -batch -i "$SSH_KEY_PPK" "$PROD_HOST")
elif command -v ssh >/dev/null 2>&1; then
    REMOTE_CMD=(ssh -o BatchMode=yes -o ConnectTimeout="$SSH_TIMEOUT")
    [ -n "$SSH_KEY" ] && REMOTE_CMD+=(-i "$SSH_KEY")
    REMOTE_CMD+=("$PROD_HOST")
else
    die "neither plink (with $SSH_KEY_PPK) nor ssh is available."
fi

remote() {
    "${REMOTE_CMD[@]}" "$@"
}

# ---------------------------------------------------------------------------
# 1. DNS
# ---------------------------------------------------------------------------
echo "==> [1/3] DNS: $CERT_DOMAIN at $AUTH_NS"
command -v dig >/dev/null 2>&1 || die "dig is required (package dnsutils / bind-utils)."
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
# 2. SSH
# ---------------------------------------------------------------------------
echo "==> [2/3] SSH: $PROD_HOST via ${REMOTE_CMD[0]}"
# GNU coreutils' timeout; Homebrew installs it as gtimeout unless gnubin is on PATH.
TIMEOUT_CMD="$(command -v timeout || command -v gtimeout || true)"
[ -n "$TIMEOUT_CMD" ] || die "timeout is required (GNU coreutils; on macOS: brew install coreutils)."
if ! "$TIMEOUT_CMD" "$SSH_TIMEOUT" "${REMOTE_CMD[@]}" true </dev/null; then
    my_ip="$(curl -s --max-time 10 https://checkip.amazonaws.com 2>/dev/null || true)"
    [ -n "$my_ip" ] || my_ip="<this machine public IP>"
    die "cannot reach $PROD_HOST over SSH within ${SSH_TIMEOUT}s. Check that the host-c Lightsail firewall allows port 22 from $my_ip/32."
fi
echo "    connected"

# ---------------------------------------------------------------------------
# 3. certbot (runs on the prod host; arguments are passed to bash -s)
# ---------------------------------------------------------------------------
mode_label=""
[ "$DRY_RUN" -eq 1 ] && mode_label=" (dry run against the Let's Encrypt staging CA)"
echo "==> [3/3] certbot on $PROD_HOST$mode_label"
remote bash -s -- "$CERT_DOMAIN" "$DRY_RUN" <<'REMOTE'
set -euo pipefail
domain="$1"
dry_run="$2"

command -v certbot >/dev/null 2>&1 || { echo "Error: certbot is not installed on $(hostname)." >&2; exit 1; }

echo "    nginx -t"
sudo nginx -t

args=(certonly --nginx --non-interactive --cert-name "$domain" -d "$domain")
# --keep-until-expiring would make a dry run a no-op once the certificate
# exists, so only the real run gets it (to stay idempotent).
if [ "$dry_run" = "1" ]; then
    args+=(--dry-run)
else
    args+=(--keep-until-expiring)
fi
echo "    certbot ${args[*]}"
sudo certbot "${args[@]}"

if [ "$dry_run" = "1" ]; then
    echo "    dry run finished: no certificate was saved."
    exit 0
fi

echo "    certificate:"
sudo certbot certificates --cert-name "$domain" | grep -E 'Certificate Name|Domains|Expiry|Certificate Path'
sudo test -s "/etc/letsencrypt/live/$domain/fullchain.pem" || { echo "Error: fullchain.pem missing for $domain." >&2; exit 1; }

echo "    renewal dry run:"
sudo certbot renew --dry-run --no-random-sleep-on-renew --cert-name "$domain" 2>&1 | tail -n 3

echo "    renewal timer:"
systemctl list-timers --all 2>/dev/null | grep -i certbot || echo "    (no systemd certbot timer listed; check snap.certbot.renew.timer or cron)"
REMOTE

echo ""
if [ "$DRY_RUN" -eq 1 ]; then
    echo "✓ Dry run passed for $CERT_DOMAIN. Re-run without --dry-run to issue the certificate."
else
    echo "✓ Certificate ready: /etc/letsencrypt/live/$CERT_DOMAIN/ on $PROD_HOST"
    echo "  Next: the nginx vhost for $CERT_DOMAIN. Remove any temporary SSH rule from the host-c Lightsail firewall."
fi
