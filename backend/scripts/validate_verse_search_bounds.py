"""절 본문 검색 캐시 크기 불변식 검증 (task#732 — 보안 감사 run-1 #4).

확정한 결함: `verse_search.search_verses`가 `lru_cache(maxsize=256)` 안에 **매칭 전체**를 담았다.
호출부는 그 뒤에야 200/20건으로 잘랐다. 그래서 서로 다른 한 글자 질의 20번으로 api 프로세스 상주
메모리가 +110MB 늘었고(실측), 컨테이너 상한 227m을 수십 번의 익명 GET으로 넘길 수 있었다.

**불변식은 경계다**(ADR 260821-000937):
  1. `search_verses`가 돌려주는 항목 수는 `limit` 이하다 — 그래야 캐시 한 칸의 크기가 묶인다.
     `total`은 그대로 전체 매칭 수다(화면의 「N개 중」 표시가 바뀌지 않게).
  2. 하한(MIN_VERSE_QUERY) 미만·상한(MAX_VERSE_QUERY) 초과 질의는 빈 결과다.
  3. `/words/{book}/verses`는 VERSE_LIMIT 이하만 돌려주고, 1자·지나치게 긴 질의는 빈 결과다.

--selftest는 일부러 전체를 돌려주는 가짜 검색에 **같은 검사 함수**를 대어 FAIL하는지 확인한다
(기준선 PASS만으론 게이트가 살아 있음을 증명하지 못한다 — ADR 260820-003946).
"""
import sys

from backend.app import verse_search as vs
from backend.app.routes import words

_FREQ = "이"            # 한 글자 — 하한 검사용
_WIDE = "하나님"         # 전체 매칭이 한도를 훨씬 넘는 2자 이상 질의
_LIMIT = 20


def _problems(search, word_verses):
    """[문제 설명] — 빈 리스트 == 불변식 성립. 기준선과 대조군이 공유한다."""
    out = []
    total, items = search(_WIDE, "all", False, _LIMIT)
    if total <= _LIMIT:
        out.append(f"대조 질의 '{_WIDE}'의 전체 매칭이 {total}건이라 한도 검사가 무의미하다")
    if len(items) > _LIMIT:
        out.append(f"search_verses가 limit={_LIMIT}인데 {len(items)}건을 돌려준다(캐시가 전체를 든다)")
    if search(_FREQ, "all", False, _LIMIT)[0] != 0:
        out.append(f"하한 미만 질의 '{_FREQ}'가 검색된다")
    if search("가" * (vs.MAX_VERSE_QUERY + 1), "all", False, _LIMIT)[0] != 0:
        out.append("상한 초과 질의가 검색된다")
    r = word_verses("all", _WIDE)
    if len(r["verses"]) > words.VERSE_LIMIT:
        out.append(f"/words 응답이 {len(r['verses'])}건 — VERSE_LIMIT {words.VERSE_LIMIT} 초과")
    if word_verses("all", _FREQ)["verses"]:
        out.append("/words가 1자 질의에 결과를 돌려준다")
    return out


def _real_search(term, book_id, match_en, limit):
    return vs.search_verses(term, book_id, match_en, limit=limit)


def _unbounded_search(term, book_id, match_en, limit):
    """대조군 — 고치기 전 동작: 길이 경계와 limit을 무시하고 매칭 전체를 돌려준다."""
    items = tuple(v for _, v in sorted(vs.overlays.bible_verses().items()) if term in (v.get("textKo") or ""))
    return len(items), items


def main(argv):
    if "--selftest" in argv:
        bad = _problems(_unbounded_search, words.get_word_verses)
        if not bad:
            print("FAIL selftest — 전체를 돌려주는 가짜 검색에 검사가 반응하지 않았다")
            return 1
        print(f"PASS selftest — 대조군에서 {len(bad)}건 검출")
        return 0
    bad = _problems(_real_search, words.get_word_verses)
    for b in bad:
        print(f"FAIL {b}")
    if bad:
        return 1
    print("PASS 절 검색 캐시 항목 수·질의 길이 경계")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
