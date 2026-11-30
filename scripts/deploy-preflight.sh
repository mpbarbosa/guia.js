#!/bin/bash
#
# deploy-preflight.sh
# -------------------
# Purpose:      Run a production deployment pre-flight checklist to verify the
#               build is complete and the dist/ folder is ready to deploy.
#
# Usage:        ./scripts/deploy-preflight.sh
#
# Arguments:    (none)
#
# Prerequisites:
#   - Must be run from the project root.
#   - Requires Node.js v20.19.0+, npm, and curl.
#   - Port 9001 must be free (used for the smoke-test preview server). The
#     script refuses to run the smoke test if anything already listens there,
#     so it never tests a server it did not start.
#
# What it does:
#   1. Checks Node.js version (warns if < v20.19.0).
#   2. Runs "npm run build"; exits 1 if build fails.
#   3. Verifies dist/index.html exists.
#   4. Verifies dist/libs/sidra/tab6579_municipios.json exists (SIDRA offline data).
#   5. Verifies dist/assets/ contains JS and CSS files.
#   6. Fails if port 9001 is already taken; otherwise starts "vite preview
#      --port 9001 --strictPort" in its own process group and smoke-tests:
#        GET /                                    → HTTP 200
#        GET /libs/sidra/tab6579_municipios.json  → HTTP 200
#   7. Stops the preview server's whole process group and prints a
#      deployment-ready summary. An EXIT/INT/TERM/HUP trap stops it on every
#      other exit path too (failed check, Ctrl-C, killed parent).
#
# Output:       Step-by-step checklist with ✅/❌ indicators; final pass/fail summary.
#
# Exit codes:
#   0  All checks passed; dist/ is ready for production deployment.
#   1  Any check failed (missing file, build error, or endpoint unreachable).
#
# Related modules: dist/, libs/sidra/tab6579_municipios.json, vite.config.js
# See also:        docs/DEPLOYMENT.md, scripts/README.md
# Production note: Deploy the ENTIRE dist/ folder including dist/libs/sidra/

set -e

echo "🚀 Production Deployment Pre-flight Checklist"
echo "=============================================="
echo ""

# 1. Check Node.js version
echo "✓ Checking Node.js version..."
NODE_VERSION=$(node --version)
if node -e "const [major, minor, patch] = process.versions.node.split('.').map(Number); process.exit(major > 20 || (major === 20 && (minor > 19 || (minor === 19 && patch >= 0))) ? 0 : 1)"; then
    echo "  ✅ Node.js version compatible ($NODE_VERSION)"
else
    echo "  ⚠️  Node.js version $NODE_VERSION (recommend v20.19.0+)"
fi

# 2. Run build
echo ""
echo "✓ Building production bundle..."
BUILD_LOG="$(mktemp "${TMPDIR:-/tmp}/vite-build.XXXXXX")"
if npm run build > "$BUILD_LOG" 2>&1; then
    echo "  ✅ Build succeeded"
    rm -f "$BUILD_LOG"
else
    echo "  ❌ Build failed — last lines of the build log ($BUILD_LOG):"
    tail -n 30 "$BUILD_LOG" | sed 's/^/    /'
    exit 1
fi

# 3. Check critical files
echo ""
echo "✓ Verifying critical files in dist/..."

if [ -f "dist/index.html" ]; then
    echo "  ✅ index.html exists"
else
    echo "  ❌ index.html missing"
    exit 1
fi

if [ -f "dist/libs/sidra/tab6579_municipios.json" ]; then
    echo "  ✅ libs/sidra/tab6579_municipios.json exists ($(du -h dist/libs/sidra/tab6579_municipios.json | cut -f1))"
else
    echo "  ❌ libs/sidra/tab6579_municipios.json MISSING - DEPLOYMENT WILL FAIL"
    exit 1
fi

if [ -d "dist/assets" ]; then
    JS_COUNT=$(find dist/assets -name "*.js" | wc -l)
    CSS_COUNT=$(find dist/assets -name "*.css" | wc -l)
    echo "  ✅ assets/ directory exists ($JS_COUNT JS files, $CSS_COUNT CSS files)"
else
    echo "  ❌ assets/ directory missing"
    exit 1
fi

# 4. Test build locally
echo ""
echo "✓ Testing production build locally..."

PREVIEW_PORT=9001
PREVIEW_URL="http://localhost:$PREVIEW_PORT"
VITE_BIN="./node_modules/.bin/vite"
PREVIEW_PID=""
PREVIEW_LOG=""

# Stop the preview server and everything it spawned. The server is started as
# the leader of its own process group, so signalling -PID reaches the whole
# group; only processes this script started are ever signalled.
stop_preview() {
    [ -n "$PREVIEW_PID" ] || return 0
    local pid=$PREVIEW_PID
    PREVIEW_PID=""
    kill -TERM -- "-$pid" 2>/dev/null || true
    for _ in $(seq 1 50); do
        kill -0 -- "-$pid" 2>/dev/null || break
        sleep 0.1
    done
    if kill -0 -- "-$pid" 2>/dev/null; then
        echo "  ⚠️  Preview server (pgid $pid) ignored SIGTERM; sending SIGKILL" >&2
        kill -KILL -- "-$pid" 2>/dev/null || true
    fi
    wait "$pid" 2>/dev/null || true
}

cleanup() {
    local status=$?
    stop_preview
    if [ -n "$PREVIEW_LOG" ] && [ -f "$PREVIEW_LOG" ]; then
        if [ "$status" -eq 0 ]; then
            rm -f "$PREVIEW_LOG"
        else
            echo "  Preview server log: $PREVIEW_LOG" >&2
        fi
    fi
}
trap cleanup EXIT
# Turn signals into a normal exit so the EXIT trap stops the preview server.
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# Is anything already listening on the port? Uses ss when present; otherwise
# any answer other than curl's "connection refused" (exit 7) counts as taken.
port_in_use() {
    if command -v ss > /dev/null 2>&1; then
        [ -n "$(ss -Hltn "sport = :$1")" ]
    else
        local rc=0
        curl -s -o /dev/null --max-time 2 "http://localhost:$1/" || rc=$?
        [ "$rc" -ne 7 ]
    fi
}

preview_failed() {
    echo "    ❌ $1"
    if [ -n "$PREVIEW_LOG" ] && [ -s "$PREVIEW_LOG" ]; then
        echo "    --- last lines of the preview server log ---"
        tail -n 20 "$PREVIEW_LOG" | sed 's/^/    /'
    fi
    exit 1
}

if [ ! -x "$VITE_BIN" ]; then
    echo "  ❌ $VITE_BIN not found — run npm install first"
    exit 1
fi

if port_in_use "$PREVIEW_PORT"; then
    echo "  ❌ Port $PREVIEW_PORT is already in use — refusing to smoke-test a server this run did not start"
    if command -v ss > /dev/null 2>&1; then
        ss -ltnp "sport = :$PREVIEW_PORT" | sed 's/^/     /'
    fi
    echo "     Often a 'vite preview' left over from an earlier run. Stop it, then re-run."
    exit 1
fi

echo "  Starting preview server on port $PREVIEW_PORT..."
PREVIEW_LOG="$(mktemp "${TMPDIR:-/tmp}/vite-preview.XXXXXX")"
# Job control on for just this launch: bash puts the background job in its own
# process group whose pgid equals $!, so stop_preview can signal the group.
# vite runs directly (not via npm) so $! is the server itself, and
# --strictPort makes it fail instead of drifting to another port.
set -m
"$VITE_BIN" preview --port "$PREVIEW_PORT" --strictPort > "$PREVIEW_LOG" 2>&1 < /dev/null &
PREVIEW_PID=$!
set +m

PREVIEW_PGID="$(ps -o pgid= -p "$PREVIEW_PID" 2>/dev/null | tr -d ' ' || true)"
if [ "$PREVIEW_PGID" != "$PREVIEW_PID" ]; then
    preview_failed "Preview server is not in its own process group (pid $PREVIEW_PID, pgid ${PREVIEW_PGID:-?})"
fi

# Wait (up to 15 s) for the server to answer, failing early if it exits.
READY=0
for _ in $(seq 1 60); do
    if ! kill -0 "$PREVIEW_PID" 2>/dev/null; then
        preview_failed "Preview server exited during startup"
    fi
    if curl -s -o /dev/null --max-time 1 "$PREVIEW_URL/"; then
        READY=1
        break
    fi
    sleep 0.25
done
[ "$READY" -eq 1 ] || preview_failed "Preview server did not start answering on port $PREVIEW_PORT within 15 s"

# Make sure the listener on the port belongs to the server this run started.
if command -v ss > /dev/null 2>&1; then
    for listener_pid in $(ss -Hltnp "sport = :$PREVIEW_PORT" | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do
        listener_pgid="$(ps -o pgid= -p "$listener_pid" 2>/dev/null | tr -d ' ' || true)"
        if [ "$listener_pgid" != "$PREVIEW_PID" ]; then
            preview_failed "Port $PREVIEW_PORT is served by pid $listener_pid, not by the preview server this run started"
        fi
    done
fi
echo "  ✅ Preview server running (pid $PREVIEW_PID)"

# Test endpoints
echo "  Testing critical endpoints..."
if curl -s -I "$PREVIEW_URL/" | grep "200 OK" > /dev/null; then
    echo "    ✅ Main page accessible"
else
    preview_failed "Main page not accessible"
fi

if curl -s -I "$PREVIEW_URL/libs/sidra/tab6579_municipios.json" | grep "200 OK" > /dev/null; then
    echo "    ✅ SIDRA JSON file accessible"
else
    preview_failed "SIDRA JSON file not accessible (404)"
fi

# Stop preview server (the EXIT trap would too; doing it here lets us confirm it)
STOPPED_PID=$PREVIEW_PID
stop_preview
if kill -0 -- "-$STOPPED_PID" 2>/dev/null; then
    echo "  ❌ Preview server (pgid $STOPPED_PID) is still running after stop"
    exit 1
fi
echo "  ✅ Preview server stopped"

# 5. Summary
echo ""
echo "=============================================="
echo "✅ All pre-flight checks passed!"
echo ""
echo "📦 Ready to deploy dist/ folder to production"
echo ""
echo "⚠️  IMPORTANT: Deploy the ENTIRE dist/ folder"
echo "   including dist/libs/sidra/ subdirectory"
echo ""
echo "See docs/DEPLOYMENT.md for deployment instructions"
