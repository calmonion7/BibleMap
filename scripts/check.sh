#!/bin/bash
# 배포 전 검증 게이트 (task#255) — 데이터 검증 + ERA_BANDS 3곳 정합 + 인트로↔실제 메뉴 정합 + 인트로 비트 여백 불변식 + 무해시 진입 라우팅 불변식 + 비유↔연표·장면 커버리지 + 장면 저작 규약 경계 + ESLint.
# 하나라도 하드 항목 실패 시 비0 종료. 환경 의존 항목은 미충족 시 스킵-경고(하드 게이트 유지):
#   - Neo4j 연대 정합: 127.0.0.1:${NEO4J_BOLT_PORT:-7687} 미기동 시 스킵(배포는 deploy/pre-deploy.sh 가 env별 포트를 준다)
#   - ESLint: frontend/node_modules 부재 시 스킵
# CHECK_STRICT=1이면 위 두 스킵이 실패로 승격된다(task#259) — 배포 경로는 반드시 이 모드로 부른다.
# 스킵-경고 계약은 단독 개발 실행용으로 유지(Neo4j 없이 파일 검증만 돌리는 정당한 용법).
# deploy/pre-deploy.sh가 빌드 전 호출하며, 단독 실행도 가능(AI 불요 CI 게이트).
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
fail=0
OUT="${TMPDIR:-/tmp}"/biblemap-check.$$.out

run() {  # run <라벨> <명령...>
  local label="$1"; shift
  if "$@" >"$OUT" 2>&1; then
    echo "  ✓ $label"
  else
    echo "  ✗ $label"; tail -8 "$OUT" | sed 's/^/      /'; fail=1
  fi
}

skip() {  # skip <라벨> <사유> — 엄격 모드에서는 스킵이 실패다
  if [ "${CHECK_STRICT:-0}" != 0 ]; then
    echo "  ✗ $1 — $2 (CHECK_STRICT: 스킵 불가)"; fail=1
  else
    echo "  ⊘ $1 스킵 — $2"
  fi
}

echo "=== check: 파일 기반 데이터 검증 (23종 + 정합 대조군) ==="
for s in covenants messianic_prophecies parables_miracles topical_verses pm_map_coverage \
         scene_coverage chapter_sections chapter_summaries quotations person_context \
         god_reliance traits era_bands_consistency approx_book_verses intro_menu_parity \
         curated_persons intro_gutter intro_entry_route event_verses sortkey_startdate \
         api_cache_headers scene_sketch_detail verse_search_bounds; do
  run "validate_$s" python3 -m "backend.scripts.validate_$s"
done
# 정합 검사 자신의 대조군(task#277·278) — 고의 드리프트 주입에 FAIL하는지 인메모리로 순회 확인.
# 기준선 PASS만으론 게이트가 살아있음을 증명하지 못한다(ADR 260820-003946).
run "validate_intro_menu_parity --selftest" python3 -m backend.scripts.validate_intro_menu_parity --selftest
run "validate_curated_persons --selftest" python3 -m backend.scripts.validate_curated_persons --selftest
# 인트로 비트 여백 불변식(task#280) — content-box 함정은 소스에 패딩이 적힌 채 시각적 여백을 0으로
# 만들어 리뷰로는 잡히지 않는다(ADR 260820-232144). 실측 여백은 scripts/uat_intro_gutter.py가 재지만
# 그건 여기 배선하지 않는다 — deploy.sh는 빌드 **전**에 check.sh를 불러 그 시점 :8080이 옛 빌드를
# 서빙하므로 초록·빨강이 둘 다 거짓이 된다. 게이트에는 브라우저 없이 항상 도는 소스 불변식만 둔다.
run "validate_intro_gutter --selftest" python3 -m backend.scripts.validate_intro_gutter --selftest
# 무해시 진입 라우팅 불변식(task#281) — 초기값이 옳게 계산된 **다음** 프레임에서 복원 effect가 덮는
# 형태였으므로, 초기값 계산만 읽는 검사는 초록이면서 화면은 허브일 수 있었다. 그래서 불변식은 "무타깃
# 판정이 정본 밖에서 또 일어나지 않는다"를 단언한다(ADR 260821-000937). 실측은 scripts/uat_intro_entry.py가
# 하지만 위 intro_gutter와 같은 이유로 여기 배선하지 않는다(빌드 전 호출 → :8080이 옛 빌드).
run "validate_intro_entry_route --selftest" python3 -m backend.scripts.validate_intro_entry_route --selftest
# 근거 절 ↔ 라벨 범위 정합(task#282) — 교차-장·장 단위 범위가 첫 절 1개만 베이킹돼 화면이
# "38:1–42:6"이라 적고 본문은 1절만 보이던 결함 클래스. 불변식은 개수가 아니라 경계다
# (베이킹 verseID 집합 == 라벨 범위 ∩ 정본 절 사전 — ADR 260821-000937·260821-125000).
# 오라클이 저장소 안 파일이라 네트워크 없이 항상 돈다.
run "validate_event_verses --selftest" python3 -m backend.scripts.validate_event_verses --selftest
# 통합 시간축 sortKey↔startDate + 표시 라벨 정합(task#283) — [[사건 연대]]가 글로 못 박았지만
# 자가 없던 축이다. **전역·교차파일**로 본다(파일 단위로 좁히면 moses→joshua 경계가 무음 통과).
# 화면에 뜨는 연도는 startDate가 아니라 yearLabel이라 라벨 축도 함께 단언한다.
# 파일만 읽어 판정하므로 Neo4j 없이 항상 돈다(게이트가 라이브 DB에 결합되지 않는다).
run "validate_sortkey_startdate --selftest" python3 -m backend.scripts.validate_sortkey_startdate --selftest
# 시대(era) 결합점 7축(task#284) — 시대 이름을 바꾸면 비유·기적 토글이 **에러도 없이** 사라지는
# 결합(TimelineView·ExploreStage의 리터럴 게이트)과 투어 era·PersonHub 사본을 이 검증기가 본다.
# 기준선 PASS만으론 살아있음을 증명하지 못한다(ADR 260820-003946) — 이 검증기엔 대조군이 없었다.
run "validate_era_bands_consistency --selftest" python3 -m backend.scripts.validate_era_bands_consistency --selftest
# API 응답 캐시 수명 상한(task#285 — 3차 헌트 #2) — 긴 max-age가 ETag 없이 붙으면 이 프로젝트의
# 표준 데이터수정 경로(data/ 편집 + restart api)로 고친 내용이 재방문 브라우저에 반영되지 않는다.
# 프론트 캐시버스터(api.js의 ?v=BUILD_ID)는 빌드타임 리터럴이라 그 경로를 원리적으로 못 덮는다.
# 불변식은 "지금 6곳"이 아니라 경계(max-age ≤ 300)다 — 새 라우트가 같은 결함을 다시 열지 못하게(ADR 260821-000937).
run "validate_api_cache_headers --selftest" python3 -m backend.scripts.validate_api_cache_headers --selftest
# 절 본문 검색 캐시 크기(task#732 — 보안 감사 run-1 #4) — 캐시가 매칭 전체를 들면 서로 다른 한 글자 질의
# 수십 번으로 api가 메모리 상한을 넘는다. 불변식은 "항목 수 ≤ limit · 길이 2~50"이다(ADR 260821-000937).
run "validate_verse_search_bounds --selftest" python3 -m backend.scripts.validate_verse_search_bounds --selftest
# 장면 스케치 저작 규약 B1~B6(task#286) — 밀도가 중앙 10선에 그쳐 "그려지는" 연출이 한 박에
# 끝나던 결함. 경계를 이 게이트가 강제한다(규약 정본은 frontend/src/sketches/lib.jsx의 주석).
# 검증기는 --dur-draw(index.css)·패널 대기(tourSketches.jsx)·stepDuration 공식(useTourPlayback.js)을
# **소스에서 파생**한다 — 상수를 복사해 두면 누가 타이밍을 바꿨을 때 게이트가 조용히 거짓 초록이 된다.
# 대조군은 B1~B6 각각의 위반을 개별 주입해 6건 모두 빨강이 되는지 확인한다(ADR 260820-003946).
run "validate_scene_sketch_detail --selftest" python3 -m backend.scripts.validate_scene_sketch_detail --selftest
# 정차지↔스케치 커버리지(task#259 → #287 갱신) — 투어별 동적 로드로 바뀌며 판정 기준이 달라졌다.
# 예전 병합 구조에선 "키가 어느 모듈에 있든" 렌더됐지만, 이제 키가 **그 투어의 모듈 밖**에 있으면
# 아무것도 안 뜬다(F 오배치 — 동적 구조가 새로 만든 무음 결함 클래스). 대조군은 A~G 7개 클래스를
# 개별 주입해 잡는지 보고, 특히 **미저작(A)과 미연결(D/E)이 다른 메시지로 갈리는지**를 단언한다 —
# 둘은 증상이 같고(무음·무오류) 처방이 정반대다.
run "validate_scene_coverage --selftest" python3 -m backend.scripts.validate_scene_coverage --selftest

echo "=== check: 인물 정본 구별성 (task#314 S2) ==="
# cast/*.jsx 5축(머리카락·수염·머리쓰개·나이대·성별) 조합이 서로 겹치지 않는지 단정한다 —
# 겹치면 서로 다른 인물이 같은 얼굴로 그려질 수 있다(구별성 1단). 기계로 강제하지 않으면
# 정본이 늘어날 때 드리프트한다(ADR 260823-221839와 같은 실패 유형).
run "check_cast_axes" python3 scripts/check_cast_axes.py

echo "=== check: GoliathScene 영역 마스크 delay 범위 연속성 (task#315 S3) ==="
# 다윗·골리앗 두 인물의 delay 범위가 연속(끊김 없음)하고 서로 겹치지 않는지 소스에서 단정한다 —
# 브라우저 없이 도는 소스 불변식이다(deploy.sh가 빌드 전에 부르므로 :8080은 옛 빌드를 서빙한다).
# make_masks.py가 같은 모듈의 derive_ranges()를 그대로 가져다 쓴다(ADR 260823-221839 따름 정리 3).
run "check_mask_ranges" python3 scripts/check_mask_ranges.py
run "check_mask_ranges --selftest" python3 scripts/check_mask_ranges.py --selftest

echo "=== check: 저작 파이프라인 정본 단일화 + scripts/ 추적 (배포 차단 가드) ==="
# [[생성 파라미터]](모델 ID·스텝·guidance·강도·크기·시드)가 scripts/canon/params.py 하나에서만
# 선언되는지, 그리고 scripts/ 아래에 미추적 파일이 없는지 본다(task#316). 둘째 축이 배포 차단인
# 이유는 위생이 아니다 — check.sh가 부르는 check_cast_axes.py·check_mask_ranges.py가 미추적이면
# 새 클론·CI에서 **게이트 자신이 깨진다**. 첫째 축은 소스만 읽으므로 GPU·생성 venv 없이 항상 돈다.
# git 미가용 시 skip 계약은 아래 forge 문서 가드와 같게 맞춘다(둘째 축이 git을 쓴다).
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  run "validate_canon_pipeline (배포 차단 가드)" python3 -m backend.scripts.validate_canon_pipeline
  run "validate_canon_pipeline --selftest (배포 차단 가드)" python3 -m backend.scripts.validate_canon_pipeline --selftest
else
  skip "validate_canon_pipeline (배포 차단 가드)" "git 미가용(작업트리 아님)"
  skip "validate_canon_pipeline --selftest (배포 차단 가드)" "git 미가용(작업트리 아님)"
fi

echo "=== check: 영구 forge 문서 추적 (배포 차단 가드) ==="
# 데이터 검증이 아니므로 위 16종 루프에 넣지 않는다(task#279).
# 표준 배포 전환(task#341) 뒤 배포는 러너의 깨끗한 체크아웃에서 돌므로 미추적 파일이 없어 배포
# 경로에서는 늘 통과한다 — 이 가드가 실제로 잡는 곳은 작업 폴더에서의 단독 실행(push 전)이다.
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  run "validate_forge_docs_tracked (배포 차단 가드)" python3 -m backend.scripts.validate_forge_docs_tracked
  run "validate_forge_docs_tracked --selftest (배포 차단 가드)" python3 -m backend.scripts.validate_forge_docs_tracked --selftest
else
  skip "validate_forge_docs_tracked (배포 차단 가드)" "git 미가용(작업트리 아님)"
  skip "validate_forge_docs_tracked --selftest (배포 차단 가드)" "git 미가용(작업트리 아님)"
fi

echo "=== check: 프론트 (ESLint · 유닛 테스트) ==="
if [ -d "$ROOT/frontend/node_modules" ]; then
  run "eslint src" bash -c "cd '$ROOT/frontend' && npx --no-install eslint src"
  run "vitest" bash -c "cd '$ROOT/frontend' && npm test --silent"
else
  skip "eslint src" "frontend/node_modules 부재"
  skip "vitest" "frontend/node_modules 부재"
fi

echo "=== check: 연대 정합 (Neo4j) ==="
if [ -f "$ROOT/.env" ]; then set -a; . "$ROOT/.env"; set +a; fi
if python3 -c "import socket; s=socket.socket(); s.settimeout(1); s.connect(('127.0.0.1',${NEO4J_BOLT_PORT:-7687})); s.close()" 2>/dev/null; then
  NEO4J_URI="${NEO4J_URI:-bolt://localhost:${NEO4J_BOLT_PORT:-7687}}" NEO4J_USER="${NEO4J_USER:-neo4j}" \
    run "validate_event_chronology" python3 -m backend.scripts.validate_event_chronology
else
  skip "validate_event_chronology" "Neo4j(127.0.0.1:${NEO4J_BOLT_PORT:-7687}) 미기동"
fi

rm -f "$OUT"
if [ "$fail" -ne 0 ]; then
  echo "=== check FAILED — 위 ✗ 항목 수정 후 재시도 ==="
  exit 1
fi
echo "=== check PASS ==="
