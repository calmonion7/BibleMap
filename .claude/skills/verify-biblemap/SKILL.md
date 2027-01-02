---
name: verify-biblemap
description: BibleMap(React 화면 + FastAPI + neo4j)을 전용 neo4j 로 띄워 Playwright 로 사용자처럼 구동하고 캡처를 남긴다. 인물의 여정과 지도, 장소, 연표, 관계, 족보, 이야기 여행(테마 투어), 검색, 본문 읽기, 통계, 홈 화면 앱과 오프라인을 증명할 때 쓴다. 화면 동작을 눈으로 확인해야 하거나 DoD 에 `verify-biblemap: features/<feature>.md` 가 있을 때 읽는다.
---

# verify-biblemap

무엇을 증명할지는 `features/` 의 파일이 정한다. 구동하는 앱은 **이 실행이 직접 띄운 것**이어야 한다. AI 와 GPU 를 쓰지 않는다.

## 처음 한 번

저장소의 맨 위 폴더에서 한다.

```
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt numpy pillow -c .claude/skills/verify-biblemap/constraints.txt
npm ci --prefix frontend && npm ci --prefix .claude/skills/verify-biblemap
```

- Playwright 는 `1.64.1` 로 고정돼 있다. 이 Mac 에 있는 Chromium 과 맞는 판이다.
- `constraints.txt` 는 파이썬 패키지가 딸려 오게 하는 것의 판이다. `backend/requirements.txt` 의 판을 올려 맞지 않으면 함께 고친다.

## 띄우기

```
DEV_DB_PORT=<비워도 되는 전용 neo4j 의 bolt 포트> RUN=<run> bash .claude/skills/verify-biblemap/scripts/launch-local.sh
```

- 화면은 4380, API 는 4381. Docker 와 nginx 는 쓰지 않는다. `serve.mjs` 가 nginx 를 대신한다.
- 띄울 때마다 `seed.py` 가 전용 neo4j 를 비우고, 저장소의 적재 스크립트를 순서대로 돌려 다시 채운다. **dev(7688)나 운영(7687)의 포트를 주지 않는다.**
- 전용 neo4j 가 없으면: `docker run -d --rm --name biblemap-verify-db --memory 768m -e NEO4J_AUTH=neo4j/biblemap-verify -e NEO4J_server_memory_heap_max__size=192m -p 127.0.0.1:55497:7687 neo4j:5`
- 마지막에 나오는 `export …` 줄을 뒤의 명령에 그대로 준다(`. <EVIDENCE_DIR>/instance.env`).
- `SKIP_BUILD=1` 이면 이미 빌드한 화면을 쓴다.

## 살펴보기(Doctor)

```
. <EVIDENCE_DIR>/instance.env && curl -fs "$BASE/health" && kill -0 $LOCAL_PIDS
```

`"neo4j":"ok"` 가 나오고 0 으로 끝나야 구동한다. `instance.env` 가 없는 앱은 구동하지 않는다.

## 구동

```
. <EVIDENCE_DIR>/instance.env
node .claude/skills/verify-biblemap/scripts/<script>.mjs --out "$EVIDENCE_DIR/<script>"
```

| 기능 | 스크립트 |
|---|---|
| [map](./features/map.md) | `map-flow.mjs` |
| [story](./features/story.md) | `story-flow.mjs` |
| [read](./features/read.md) | `read-flow.mjs` |
| [pwa](./features/pwa.md) | `pwa-flow.mjs` |

- `0` 은 모두 통과, `1` 은 실패. 화면 오류나 400 이상의 응답이 하나라도 있으면 실패다. 스크립트가 일부러 낸 500 만 `open` 의 `broke` 에 적어 뺀다.
- 지도의 바탕 그림과 글꼴은 바깥에서 온다. 구동할 때는 빈 것으로 대신한다. 그래서 바탕 그림은 확인하지 않고, 지도 위 글자는 이 Mac 의 글꼴로 보인다.
- 실패하면 단언을 고쳐 통과시키지 않는다. 먼저 살펴보기를 하고, 앱과 지도 가운데 어느 쪽이 틀렸는지 가린다.
- 새 화면은 `scripts/lib.mjs` 의 `drive` 로 스크립트를 하나 더 쓴다. 지도 화면을 여럿 함께 볼 때는 한꺼번에 열지 말고 `inTurn` 에 일(함수)을 넘긴다. 한 번에 여섯 개까지만 하고, 끝난 일의 화면은 늦은 오류까지 본 뒤 닫는다. 직접 닫을 때도 `closeLater` 를 쓴다. 화면 여럿을 견주는 일은 화면마다 따로 넘긴다.

`scripts/check-core.sh <증거 폴더>` 는 띄우기, 모든 구동, 내리기를 한 번에 한다.

## 파이썬 테스트

```
.venv/bin/python3 .claude/skills/verify-biblemap/scripts/canon-tests.py
```

`scripts/canon` 의 테스트를 모두 돌린다. `known-failures.txt` 는 main 에서 이미 실패하던 것과, 저장소에 없는 그림이나 모델이 있어야 통과하는 것이다. 그 밖의 실패가 있으면 1 로 끝난다. 새 실패를 이 목록에 넣지 않는다.

## 떠 있는 dev 확인

```
node .claude/skills/verify-biblemap/scripts/dev-check.mjs --out <캡처 폴더>
```

배포된 dev(`http://localhost:8082`)를 읽기만 한다. Catalyst 자동 진행이 dev 배포 뒤 합격을 정하는 명령이다. 로그인이 없고, 서버에 남기는 것도 없다.

## 내리기

```
EVIDENCE_DIR=<경로> bash .claude/skills/verify-biblemap/scripts/teardown.sh
```

기록한 프로세스만 내린다. 띄우기나 구동이 실패해도 마지막에 항상 한다. 증거는 남는다.

## 전용 그래프의 자료

`seed/theographic.json.gz` 는 [theographic-bible-metadata](https://github.com/robertrouse/theographic-bible-metadata)(CC BY-SA 4.0)에서 적재 스크립트가 읽는 칸만 남긴 것이다. 받은 커밋은 `4ef1437fc4dbc8bdb8108ce9c734c55f91c54d92`. 운영의 그래프와 거의 같지만 똑같지는 않다.
