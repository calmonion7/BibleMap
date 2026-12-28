"""scripts/canon 의 파이썬 테스트를 모두 돌린다. known-failures.txt 에 없는 실패가 하나라도 있으면 1 로 끝난다.

그 목록은 2026-12-28 의 main 에서 이미 실패하던 것과, 저장소에 없는 그림이나 모델이 있어야 통과하는 것이다(배포 전 검사 scripts/check.sh 는 이 테스트를 돌리지 않는다).
새 실패를 목록에 넣어 통과시키지 않는다. 목록의 것을 고쳤으면 그 줄을 지운다.
사용: .venv/bin/python3 .claude/skills/verify-biblemap/scripts/canon-tests.py
"""
import os
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
CANON = HERE.parents[3] / "scripts" / "canon"
known = {line.strip() for line in (HERE.parent / "known-failures.txt").read_text().splitlines() if line.strip() and not line.startswith("#")}

sys.dont_write_bytecode = True
os.chdir(CANON)
suite = unittest.defaultTestLoader.discover(str(CANON), pattern="test_*.py")
result = unittest.TextTestRunner(verbosity=0, stream=sys.stdout).run(suite)
bad = {t.id() for t, _ in result.failures + result.errors} | {t.id() for t in result.unexpectedSuccesses}
print(f"canon: {result.testsRun}개 가운데 실패 {len(bad)}(이미 알던 것 {len(bad & known)}) · 건너뜀 {len(result.skipped)}")
for t, why in result.skipped:
    print(f"  건너뜀 {t.id()}: {why}")
for name in sorted(known - bad):
    print(f"  목록에 있지만 이번에는 통과함: {name}")
for name in sorted(bad - known):
    print(f"  새 실패: {name}")
sys.exit(1 if bad - known or not result.testsRun else 0)
