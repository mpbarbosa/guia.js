# Deployment Guide

## Production Deployment Checklist

### Build Process

1. **Run production build**:

   ```bash
   npm run build
   ```

2. **Verify build output** (`dist/` folder):
   - `index.html` - Main application entry point
   - `assets/` - JavaScript bundles and CSS files
   - `service-worker.js` - Service worker (if applicable)

### Deployment Structure

Your production server must serve files with this exact structure:

```
your-domain.com/
├── index.html
├── assets/
│   ├── *.js (JavaScript bundles)
│   ├── *.css (Stylesheets)
│   └── favicon.ico
└── service-worker.js (optional)
```

### Verification Steps

After deployment, verify these URLs are accessible:

```bash
# Main application
curl -I https://your-domain.com/

# Should return: HTTP 200 OK
```

### Common Deployment Issues

#### CORS/Network Errors for Nominatim API

**Symptoms**:

```
TypeError: Failed to fetch
GET https://nominatim.openstreetmap.org/reverse 404/CORS error
```

**Causes**:

1. OpenStreetMap Nominatim API blocked by CORS policy
2. Network firewall blocking external API calls
3. Rate limiting (HTTP 429) from excessive requests
4. Server SSL/TLS configuration issues

**Solution**:
The application has **automatic CORS fallback** enabled in production:

1. First attempt: Direct connection to Nominatim API
2. On failure: Automatic retry via CORS proxy (https://api.allorigins.win)
3. User notification if both attempts fail

**Server Configuration** (Optional CORS Headers):
If hosting your own reverse geocoding service, ensure CORS headers allow access from your domain.

### Server Configuration

#### Apache (.htaccess)

```apache
# Allow JSON files
<FilesMatch "\\.json$">
    Header set Access-Control-Allow-Origin "*"
    Header set Content-Type "application/json"
</FilesMatch>

# Enable gzip compression for JSON
<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE application/json
</IfModule>
```

### Vite Build Configuration

The build process (via `vite.config.js`) automatically:

- Copies `public/` (service worker, icons, offline page) to `dist/`
- Minifies JavaScript with Terser
- Generates source maps
- Creates code-split bundles

**Do not modify** the build output manually - always redeploy from a fresh build.

### Deploying to mpbarbosa.com (Automated)

Use `scripts/deploy.sh` to run the production preflight, then publish the app to the
[mpbarbosa.com](https://github.com/mpbarbosa/mpbarbosa.com) website repository in one step:

> **Public URL:** the app is served at **<https://guia.mpbarbosa.com/>**. The nginx
> vhost for that host has `root /var/www/mpbarbosa.com/guia_js`, so the staging
> subtree stays `guia_js/`. The old `https://mpbarbosa.com/guia_js/` path serves
> the same files until a path-preserving 301 to the subdomain is installed on the
> main vhost. Going live on the prod host is covered by the `go-live-prod` skill
> (`.claude/skills/go-live-prod/SKILL.md`).

```bash
# Run the full deploy pipeline
npm run deploy
# or directly:
./scripts/deploy.sh
```

**What the script does**:

1. Runs `npm run build` to compile `dist/`
2. Refuses to run unless both `guia_js` and `mpbarbosa.com` have clean worktrees
3. Fast-forwards `mpbarbosa.com` from its upstream with `git pull --ff-only`
4. Runs `scripts/deploy-preflight.sh` to verify `dist/` is deploy-ready
5. Rsyncs `dist/` → `$MPBARBOSA_COM_ROOT/guia_js/` (default: `/home/mpb/Documents/GitHub/mpbarbosa.com`)
6. If there are changes in `mpbarbosa.com/guia_js`:
   - `git add -A -- guia_js`
   - `git commit -m "chore(deploy): publish guia_js <version> (<sha>)"`
   - `git push`
7. Skips the git step if there is nothing new to commit under `guia_js/`.

**Prerequisites**:

- `mpbarbosa.com` repository cloned at `$MPBARBOSA_COM_ROOT`
- clean worktrees in both `guia_js` and `mpbarbosa.com`
- `rsync` on `PATH`
- git push access to the `mpbarbosa.com` remote

Override the repository path with an environment variable:

```bash
MPBARBOSA_COM_ROOT=~/repos/mpbarbosa.com ./scripts/deploy.sh
```

See `scripts/README.md` for full reference documentation.

---

### Testing Production Build Locally

Before deploying to production, test the build locally:

```bash
# Build
npm run build

# Preview (serves dist/ folder on port 9001)
npm run preview

# Test the main page
curl -I http://localhost:9001/
```

### CDN Deployment (Optional)

If using a CDN (e.g., jsDelivr, Cloudflare), ensure:

1. JSON files (e.g. `manifest.json`) have correct MIME types
2. CORS headers allow cross-origin requests

### Rollback Procedure

If a deployment fails:

1. **Keep previous build**: Always keep the last working `dist/` folder
2. **Redeploy previous version**: Upload previous `dist/` folder
3. **Verify**: Test critical endpoints after rollback
4. **Investigate**: Check build logs and server logs

### Monitoring

After deployment, monitor for these errors:

**CORS/Geocoding Errors** (Expected in production):

```javascript
// First fetch attempt (expected to fail with CORS)
"TypeError: Failed to fetch"
"GET https://nominatim.openstreetmap.org/reverse"

// Automatic fallback (should succeed)
"Retrying with CORS proxy fallback..."
"CORS proxy fallback succeeded"
```

If you see `"CORS proxy fallback also failed"`, check:

1. Network connectivity from production server
2. Firewall rules blocking external API calls
3. SSL/TLS certificate issues

**Performance Monitoring**:

- Monitor CORS fallback frequency (should decrease over time)
- Track geocoding success rate (should be >95%)
- Watch for rate limiting errors (HTTP 429)

---

**Last Updated**: 2026-02-16
**Version**: 0.28.10-alpha
