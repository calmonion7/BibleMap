#!/usr/bin/env bash
# 앱을 launch-local.sh 로 띄워 핵심 흐름을 구동하고, 하나라도 실패하면 1 로 끝난다. Catalyst 자동 진행의 「브라우저 테스트」다.
# 사용:  DEV_DB_PORT=<전용 neo4j 의 bolt 포트> bash .claude/skills/verify-biblemap/scripts/check-core.sh <증거 폴더>
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export VERIFY_DIR="${1:?증거를 둘 폴더가 필요하다}" RUN=core
mkdir -p "$VERIFY_DIR"
bash "$HERE/launch-local.sh" > "$VERIFY_DIR/launch.env" || exit 1
. "$VERIFY_DIR/launch.env"
trap 'bash "$HERE/teardown.sh"' EXIT
# dev-check 는 dev 배포 뒤에 돌릴 확인이 이 코드에서도 통과하는지 본다
rc=0 pids=() names=(map-flow story-flow read-flow pwa-flow dev-check)
for s in "${names[@]}"; do node "$HERE/$s.mjs" --base "$BASE" --out "$EVIDENCE_DIR/$s" > "$VERIFY_DIR/$s.out" 2>&1 & pids+=($!); done
for i in "${!pids[@]}"; do wait "${pids[$i]}" || { rc=1; echo "실패: ${names[$i]}"; }; cat "$VERIFY_DIR/${names[$i]}.out"; done
exit "$rc"
