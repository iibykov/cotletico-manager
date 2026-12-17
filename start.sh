#!/bin/sh
# Boot from a checkout on macOS or Linux. A subsequent launch works offline.
set -eu
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
    python3 -m venv .venv
fi
if [ ! -f .venv/.cotletico-deps ] || [ requirements.txt -nt .venv/.cotletico-deps ]; then
    if command -v uv >/dev/null 2>&1; then
        uv pip install --python .venv/bin/python -r requirements.txt
    elif [ -x .venv/bin/uv ]; then
        .venv/bin/uv pip install --python .venv/bin/python -r requirements.txt
    else
        .venv/bin/python -m pip install -r requirements.txt
    fi
    touch .venv/.cotletico-deps
fi
if [ ! -f web/dist/index.html ] || [ web/package-lock.json -nt web/dist/index.html ] || [ web/index.html -nt web/dist/index.html ] || [ -n "$(find web/src web/public web/vite.config.ts -newer web/dist/index.html -print -quit)" ]; then
    (cd web && npm ci && npm run build)
fi
exec .venv/bin/python -m uvicorn src.api:app --host 127.0.0.1 --port "${PORT:-8822}"
