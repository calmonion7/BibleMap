"""전용 neo4j 를 비우고, 저장소의 적재 스크립트를 순서대로 돌려 그래프를 다시 만든다. 인터넷을 쓰지 않는다.

사용: NEO4J_URI=bolt://127.0.0.1:<전용 포트> NEO4J_PASSWORD=<비밀번호> python3 seed.py
**있는 자료를 모두 지운다.** prod(7687)와 dev(7688)의 포트를 주면 멈춘다.

- 원본(theographic)은 seed/theographic.json.gz 에서 읽는다. 적재 스크립트가 인터넷에서 받는 자리를 이 파일로 바꿔 준다.
- 저장소의 사본에서 돌린다. apply_event_dedupe.py 가 data/ 의 파일을 고쳐 쓸 수 있기 때문이다.
"""
import contextlib
import gzip
import io
import json
import os
import re
import runpy
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
# 뒤의 것이 앞의 노드를 찾아 잇는다. 책은 연대 교정과 상관없이 원본 사건으로 연도를 셈한다
ORDER = ["load_theographic", "load_books", "load_authored_persons", "load_authored_genealogy", "load_authored_mothers",
         "enrich_place_coords", "load_person_events", "load_verse_events", "load_authored_events", "apply_event_dedupe",
         "inject_ko_names", "inject_date_corrections", "inject_book_context", "inject_person_context", "inject_person_traits",
         "inject_place_context"]

uri = os.environ["NEO4J_URI"]
if re.search(r":(7687|7688)\b", uri) or not re.search(r":\d+$", uri):
    sys.exit(f"seed: 전용 neo4j 의 주소가 아니다: {uri}")

from neo4j import GraphDatabase  # noqa: E402

with gzip.open(HERE.parent / "seed" / "theographic.json.gz") as f:
    raw = json.load(f)
urllib.request.urlopen = lambda url: io.BytesIO(json.dumps(raw[Path(url).stem]).encode())

with GraphDatabase.driver(uri, auth=("neo4j", os.environ["NEO4J_PASSWORD"])) as driver, driver.session() as session:
    session.run("MATCH (n) CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 2000 ROWS").consume()

with tempfile.TemporaryDirectory() as tmp:
    for d in ("backend", "data"):
        shutil.copytree(ROOT / d, Path(tmp) / d)
    scripts = Path(tmp) / "backend" / "scripts"
    sys.path.insert(0, str(scripts))
    for name in ORDER:
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                runpy.run_path(str(scripts / f"{name}.py"), run_name="__main__")
        except BaseException:
            print(out.getvalue()[-2000:], file=sys.stderr)
            print(f"seed: {name}.py 가 실패했다", file=sys.stderr)
            raise
        if name == "load_theographic":
            # 가족 때문에 더한 인물(wip)은 사건과 잇지 않는다(ADR-0021). 빈 그래프에 적재하면 이어지므로 운영의 그래프처럼 뗀다
            with GraphDatabase.driver(uri, auth=("neo4j", os.environ["NEO4J_PASSWORD"])) as driver, driver.session() as session:
                session.run("MATCH (:Event)-[r:HAS_PARTICIPANT]->(:Person {status: 'wip'}) DELETE r").consume()

with GraphDatabase.driver(uri, auth=("neo4j", os.environ["NEO4J_PASSWORD"])) as driver, driver.session() as session:
    n = session.run("MATCH (n) RETURN count(n)").single()[0]
    r = session.run("MATCH ()-[r]->() RETURN count(r)").single()[0]
print(f"seed: 노드 {n} 관계 {r}")
