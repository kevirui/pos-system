#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="/home/buendiacapilla/pos-despensa"
cd "$REPO_DIR"

echo "==> Actualizando código desde GitHub..."
git pull --ff-only

echo "==> Actualizando dependencias Python..."
"$REPO_DIR/backend/venv/bin/pip" install -q -r "$REPO_DIR/backend/requirements.txt"

echo "==> Compilando frontend (React + Vite)..."
cd "$REPO_DIR/frontend"
npm ci --no-audit --no-fund
npm run build

echo "==> Reiniciando servicio pos-despensa..."
sudo systemctl restart pos-despensa.service
sudo systemctl status pos-despensa.service --no-pager -n 5
