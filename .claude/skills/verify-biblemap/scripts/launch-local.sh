#!/usr/bin/env bash
# API 와 화면을 프로세스로 띄운다(Docker 없이). 마지막에 EVIDENCE_DIR 등을 내고, 그 뒤 구동 스크립트와 teardown.sh 에 그대로 넘긴다.
# 사용:  DEV_DB_PORT=<전용 neo4j 의 bolt 포트> RUN=<run> bash .claude/skills/verify-biblemap/scripts/launch-local.sh
#   전용 neo4j(neo4j/biblemap-verify@127.0.0.1:$DEV_DB_PORT)를 비우고 저장소의 자료로 새로 채운다.
#   SKIP_BUILD=1 = 있는 frontend/dist 를 쓴다. VERIFY_DIR = 증거를 둘 곳(기본 .forge/scratch/verify).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../../../.." && pwd)"
RUN="${RUN:-verify}" VERIFY_DIR="${VERIFY_DIR:-$ROOT/.forge/scratch/verify}"
export EVIDENCE_DIR="$VERIFY_DIR/$RUN/$(date +%y%m%d-%H%M%S)"
PORT=4380 APORT=4381
BASE="http://localhost:$PORT"
export NEO4J_URI="bolt://127.0.0.1:${DEV_DB_PORT:?DEV_DB_PORT 가 필요하다(비워도 되는 전용 neo4j)}" NEO4J_USER=neo4j NEO4J_PASSWORD=biblemap-verify
PY="$ROOT/.venv/bin/python3"

mkdir -p "$EVIDENCE_DIR"
for p in $PORT $APORT; do ! curl -s -m 2 -o /dev/null "http://127.0.0.1:$p/health" || { echo "launch-local: 포트 $p 를 이미 쓰고 있다. 앞에 띄운 것을 teardown.sh 로 내린다" >&2; exit 2; }; done

cd "$ROOT"
[ "${SKIP_BUILD:-}" = 1 ] && [ -f frontend/dist/index.html ] || (cd frontend && npm run build) >&2
"$PY" -B "$HERE/seed.py" >&2

"$PY" -B -m uvicorn backend.app.main:app --host 127.0.0.1 --port "$APORT" > "$EVIDENCE_DIR/api.log" 2>&1 & API=$!
node "$HERE/serve.mjs" "$PORT" "$APORT" frontend/dist > "$EVIDENCE_DIR/web.log" 2>&1 & WEB=$!
{
  printf 'export EVIDENCE_DIR=%q\n' "$EVIDENCE_DIR"
  printf 'export BASE=%q\n' "$BASE"
  printf 'export LOCAL_PIDS=%q\n' "$API $WEB"
} > "$EVIDENCE_DIR/instance.env"

for _ in $(seq 1 60); do
  if curl -fs -m 5 "$BASE/health" 2>/dev/null | grep -q '"neo4j":"ok"'; then cat "$EVIDENCE_DIR/instance.env"; exit 0; fi
  sleep 1
done
echo "launch-local: 60초 안에 뜨지 않았다. 정리한다" >&2
tail -20 "$EVIDENCE_DIR"/*.log >&2
bash "$HERE/teardown.sh" >&2 || true
exit 3
