#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
# STTPMP Smart Redeploy Script
#
# USAGE:
#   ./update.sh              → auto-detect via git (pull + smart rebuild)
#   ./update.sh --all        → paksa rebuild semua
#   ./update.sh --restart    → restart PM2 sahaja (tanpa build)
#   ./update.sh --skip-pull  → langkau git pull
#   ./update.sh --no-install → langkau npm install
#   ./update.sh -h           → bantuan
# ═══════════════════════════════════════════════════════════════════════════

APP_DIR="/root/sttpmp"
APP_NAME="sttpmp"
LOG_DIR="$APP_DIR/logs"
DEPLOY_LOG="$LOG_DIR/deploy.log"
mkdir -p "$LOG_DIR"

# Colours
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

_ts()  { date '+%H:%M:%S'; }
_log() { echo -e "$(_ts) $*" | tee -a "$DEPLOY_LOG"; }
ok()   { _log "${GREEN}✔${NC}  $*"; }
info() { _log "${CYAN}→${NC}  $*"; }
warn() { _log "${YELLOW}⚠${NC}  $*"; }
fail() { _log "${RED}✖${NC}  $*"; exit 1; }

# CLI flags
OPT_ALL=false; OPT_RESTART=false; OPT_SKIP_PULL=false; OPT_NO_INSTALL=false

for arg in "$@"; do
  case "$arg" in
    --all)         OPT_ALL=true ;;
    --restart)     OPT_RESTART=true ;;
    --skip-pull)   OPT_SKIP_PULL=true ;;
    --no-install)  OPT_NO_INSTALL=true ;;
    -h|--help)
      sed -n '3,10p' "$0" | sed 's/^# /  /; s/^#//'
      exit 0 ;;
    *) fail "Flag tidak dikenali: $arg  (guna -h untuk bantuan)" ;;
  esac
done

cd "$APP_DIR"

echo -e "\n${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e " 🚀  STTPMP Redeploy — $(date '+%Y-%m-%d %H:%M:%S')"
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}\n"

# ── Restart sahaja ──────────────────────────────────────────────────────────
if $OPT_RESTART; then
  info "Restart PM2 sahaja..."
  pm2 restart "$APP_NAME" && ok "PM2 restarted" || fail "PM2 restart gagal"
  pm2 status "$APP_NAME"
  exit 0
fi

# ── Git pull ────────────────────────────────────────────────────────────────
if ! $OPT_SKIP_PULL; then
  info "Pulling from GitHub (main)..."
  PULL_OUTPUT=$(git pull origin main 2>&1)
  echo "$PULL_OUTPUT" | tee -a "$DEPLOY_LOG"

  if echo "$PULL_OUTPUT" | grep -q "Already up to date"; then
    if ! $OPT_ALL; then
      warn "Tiada perubahan dari GitHub."
      read -t 10 -p "  Teruskan rebuild juga? [y/N] " ans || ans="N"
      if [[ ! "$ans" =~ ^[Yy]$ ]]; then
        info "Tiada tindakan. Guna --all untuk paksa rebuild."
        exit 0
      fi
    fi
  fi
  ok "Git pull selesai"
fi

# ── Detect perubahan ────────────────────────────────────────────────────────
NEED_INSTALL=false
NEED_BUILD=false

if $OPT_ALL; then
  NEED_INSTALL=true
  NEED_BUILD=true
else
  # Semak sama ada package.json berubah
  if git diff HEAD~1 HEAD --name-only 2>/dev/null | grep -q "package.json\|package-lock.json"; then
    NEED_INSTALL=true
  fi
  # Semak sama ada source code berubah
  if git diff HEAD~1 HEAD --name-only 2>/dev/null | grep -qE "^src/|^public/|next\.config|tailwind|postcss|globals\.css"; then
    NEED_BUILD=true
  fi
  # Kalau detect ada perubahan tapi tak confirm jenis — rebuild semua
  if ! $NEED_BUILD && ! $NEED_INSTALL; then
    NEED_BUILD=true
  fi
fi

# ── npm install ─────────────────────────────────────────────────────────────
if $NEED_INSTALL && ! $OPT_NO_INSTALL; then
  info "Installing dependencies..."
  npm install 2>&1 | tail -5 | tee -a "$DEPLOY_LOG"
  ok "npm install selesai"
elif $OPT_NO_INSTALL; then
  warn "npm install dilangkau (--no-install)"
fi

# ── Build ───────────────────────────────────────────────────────────────────
if $NEED_BUILD; then
  info "Building Next.js app..."
  npm run build 2>&1 | tee -a "$DEPLOY_LOG"
  if [ ${PIPESTATUS[0]} -ne 0 ]; then
    fail "Build gagal! Semak log di $DEPLOY_LOG"
  fi
  ok "Build selesai"
fi

# ── Restart PM2 ─────────────────────────────────────────────────────────────
info "Restarting PM2 ($APP_NAME)..."
pm2 restart "$APP_NAME" 2>&1 | tee -a "$DEPLOY_LOG"
ok "PM2 restarted"

# ── Done ────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
ok "Redeploy STTPMP selesai! 🎉"
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}\n"
echo -e "${GREEN}🌐 URL:${NC} http://45.127.7.201"
echo -e "${GREEN}📋 Log:${NC} $DEPLOY_LOG\n"
pm2 status "$APP_NAME"
