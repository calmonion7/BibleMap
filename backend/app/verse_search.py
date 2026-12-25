"""절 본문 검색 공용 헬퍼 — 통합 검색(`/search`)과 단어 절 목록(`/words/{book_id}/verses`)이 함께 쓴다(task#267).

정본 절 사전(`overlays.bible_verses()`, 키 `BBCCCVVV`)을 substring 스캔한다. 역색인이 아니라
31,103절 전수 스캔이므로 질의 단위 `lru_cache`로 반복 질의를 흡수한다(CONCERNS "전수 스캔" 항목과 같은 성질).
"""

import functools

from . import overlays

# 1자 질의는 사실상 전체 매칭이라 절 검색을 하지 않는다. 상한은 화면의 단어(2~6자)보다 넉넉하게.
MIN_VERSE_QUERY = 2
MAX_VERSE_QUERY = 50


@functools.lru_cache(maxsize=256)
def search_verses(term: str, book_id: str = "all", match_en: bool = False, limit: int = 200) -> tuple:
    """`term`을 포함하는 절을 정경 순서로 반환 — `(total, (항목, ...))`.

    항목은 `{verseId, bookId, chapter, verse, ref, textKo, textEn}`. `match_en`이 참이면
    `textEn`도 대소문자 무시로 매칭한다. 항목은 **앞 `limit`개만** 만들어 돌려주고 `total`은 전체 개수다.
    캐시가 전체 결과를 들고 있으면 서로 다른 한 글자 질의 수십 번으로 api 컨테이너가 메모리 상한을
    넘었다(보안 감사 run-1 #4, 20요청 +110MB 실측) — 그래서 항목 수를 여기서 묶는다.
    """
    term = term.strip()
    if not (MIN_VERSE_QUERY <= len(term) <= MAX_VERSE_QUERY):
        return 0, ()

    books = overlays.books_ko()
    book_ids = list(books)  # 정경 순서 1~66 = 절 키 BBCCCVVV의 BB
    prefix = None
    if book_id != "all":
        if book_id not in books:
            return 0, ()
        prefix = f"{book_ids.index(book_id) + 1:02d}"

    term_en = term.lower() if match_en else None
    items = []
    total = 0
    for key in sorted(overlays.bible_verses()):
        if prefix and not key.startswith(prefix):
            continue
        v = overlays.bible_verses()[key]
        ko = v.get("textKo") or ""
        en = v.get("textEn") or ""
        if term not in ko and not (term_en and term_en in en.lower()):
            continue
        total += 1
        if len(items) >= limit:
            continue
        bb = int(key[:2])
        chapter, verse = int(key[2:5]), int(key[5:8])
        meta = books.get(book_ids[bb - 1]) or {}
        abbr = (meta.get("alias") or [meta.get("ko", "")])[0]
        items.append({
            "verseId": key,
            "bookId": book_ids[bb - 1],
            "chapter": chapter,
            "verse": verse,
            "ref": f"{abbr} {chapter}:{verse}",
            "textKo": ko,
            "textEn": en,
        })
    return total, tuple(items)
