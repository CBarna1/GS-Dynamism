#!/bin/bash
# deploy.sh — Pull latest code, rebuild frontend, restart app
# Run from the server: bash /var/www/guidingstarszm/deploy.sh

set -e  # Exit immediately on any error

APP_DIR="/var/www/guidingstarszm"

# Node, npm and pm2 come from nvm, which only loads in interactive shells;
# load it here so the script also works over a one-off SSH command.
if ! command -v npm >/dev/null 2>&1; then
  export NVM_DIR="$HOME/.nvm"
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
fi
command -v npm >/dev/null 2>&1 || { echo "npm not found: install Node or nvm first" >&2; exit 1; }
command -v pm2 >/dev/null 2>&1 || { echo "pm2 not found" >&2; exit 1; }
echo "──────────────────────────────────────────"
echo "  Deploying Guiding Stars..."
echo "──────────────────────────────────────────"

# 1. Pull latest code from Git
cd "$APP_DIR"
echo "[1/5] Pulling latest code..."
# frontend/dist is rebuilt below, so discard the previous build first;
# otherwise it blocks the pull. (Uploads live in backend/public/uploads.)
git checkout -- frontend/dist
git clean -fdq frontend/dist
# Lock files come from Git; discard any copy rewritten by an earlier install
git checkout -- frontend/package-lock.json backend/package-lock.json
git pull origin main

# 2. Install/update backend dependencies
echo "[2/5] Installing backend dependencies..."
cd "$APP_DIR/backend"
npm ci --omit=dev   # exact versions from package-lock.json; never rewrites it

# 3. Install frontend dependencies and build
echo "[3/5] Building frontend..."
cd "$APP_DIR/frontend"
npm ci
npm run build

# 4. Run any pending database scripts (safe to re-run)
echo "[4/5] Running database migrations..."
cd "$APP_DIR/backend"
# Round 2 columns first: the cohorts migration reads cohorts through the current model
node scripts/migrateRound2.js    # Round 2 columns (safe to re-run)
node scripts/migrateCohorts.js   # cohorts + privacy columns (safe to re-run)
# Uncomment any migration scripts you need to run:
# node scripts/migrateVideoSupport.js
# node scripts/seedMissingContentFields.js

# 5. Restart the app via PM2
echo "[5/5] Restarting app with PM2..."
pm2 restart guiding-stars --update-env

echo ""
echo "✓ Deployment complete!"
echo "  App status: pm2 status"
echo "  Live logs:  pm2 logs guiding-stars"
