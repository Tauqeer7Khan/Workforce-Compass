#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-dev}"
if [[ "$MODE" != "dev" && "$MODE" != "prod" ]]; then
  echo "Usage: $0 [dev|prod]" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
FRONTEND_DIR="$SCRIPT_DIR/frontend"
OLLAMA_URL="${OLLAMA_BASE_URL:-http://localhost:11434}"
OLLAMA_MODEL="${OLLAMA_MODEL:-qwen3.5:4b}"

BACKEND_PID=""
FRONTEND_PID=""

if [[ ! -x "$BACKEND_DIR/.venv/bin/uvicorn" ]]; then
  echo "Error: backend/.venv/bin/uvicorn not found. Run backend setup first." >&2
  exit 1
fi

if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
  echo "Error: frontend/node_modules not found. Run 'npm install' in frontend/ first." >&2
  exit 1
fi

check_port_free() {
  local port="$1"
  local holders
  holders="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
  if [[ -n "$holders" ]]; then
    echo "Error: Port $port is already in use:" >&2
    echo "$holders" >&2
    exit 1
  fi
}

check_port_free 8000
check_port_free 3000

cleanup() {
  echo ""
  echo "Shutting down Workforce Compass process group..."
  trap - SIGINT SIGTERM
  if [[ -n "$FRONTEND_PID" ]]; then
    pkill -TERM -P "$FRONTEND_PID" 2>/dev/null || true
    kill -TERM "$FRONTEND_PID" 2>/dev/null || true
  fi
  if [[ -n "$BACKEND_PID" ]]; then
    pkill -TERM -P "$BACKEND_PID" 2>/dev/null || true
    kill -TERM "$BACKEND_PID" 2>/dev/null || true
  fi
  wait 2>/dev/null || true
  echo "Stopped cleanly."
}

trap cleanup SIGINT SIGTERM

echo "============================================================"
echo "  Workforce Compass — Mode: $MODE"
echo "============================================================"

# 1. Check Ollama & pre-warm model if reachable
if curl -fsS --max-time 2 "$OLLAMA_URL/api/tags" >/dev/null 2>&1; then
  echo "[Ollama] Reachable at $OLLAMA_URL. Pre-warming $OLLAMA_MODEL..."
  curl -fsS --max-time 30 "$OLLAMA_URL/api/chat" \
    -H "Content-Type: application/json" \
    -d "{\"model\":\"$OLLAMA_MODEL\",\"stream\":false,\"think\":false,\"keep_alive\":\"30m\",\"options\":{\"num_predict\":8},\"messages\":[{\"role\":\"user\",\"content\":\"ping\"}]}" \
    >/dev/null 2>&1 || true
  echo "[Ollama] $OLLAMA_MODEL warm and ready."
else
  echo "[Ollama] Warning: Not reachable at $OLLAMA_URL."
  echo "         Workforce Compass will automatically use Non-AI Deterministic Rules Mode."
fi

# 2. Build frontend first in prod mode
if [[ "$MODE" == "prod" ]]; then
  echo "[Frontend] Building production bundle..."
  (cd "$FRONTEND_DIR" && npm run build)
fi

# 3. Start FastAPI backend
echo "[Backend] Starting FastAPI server on http://127.0.0.1:8000..."
(
  cd "$BACKEND_DIR"
  exec "$BACKEND_DIR/.venv/bin/uvicorn" main:app --host 127.0.0.1 --port 8000
) &
BACKEND_PID=$!

echo "[Backend] Waiting for http://127.0.0.1:8000/api/health..."
for _ in $(seq 1 30); do
  if curl -fsS --max-time 1 "http://127.0.0.1:8000/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

# 4. Start Next.js frontend
if [[ "$MODE" == "prod" ]]; then
  echo "[Frontend] Starting Next.js production server on http://127.0.0.1:3000..."
  (
    cd "$FRONTEND_DIR"
    exec npm start -- --hostname 127.0.0.1 --port 3000
  ) &
else
  echo "[Frontend] Starting Next.js dev server on http://127.0.0.1:3000..."
  (
    cd "$FRONTEND_DIR"
    exec npm run dev -- --hostname 127.0.0.1 --port 3000
  ) &
fi
FRONTEND_PID=$!

echo ""
echo "------------------------------------------------------------"
echo "  Executive Dashboard:        http://127.0.0.1:3000"
echo "  Live FastAPI / ML Swagger:  http://127.0.0.1:8000/docs"
echo "  Press Ctrl+C to stop both services cleanly."
echo "------------------------------------------------------------"
echo ""

wait
