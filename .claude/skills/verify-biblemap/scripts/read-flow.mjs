// 처음 화면과 책: 소개 → 검색 → 본문 → 읽음 표시 → 책 정보 → 단어 분포 → 통계 → 주제 성구 → 통사 연표.
// 사용:  node .claude/skills/verify-biblemap/scripts/read-flow.mjs --base http://localhost:4380 --out <캡처 폴더>
import { drive } from "./lib.mjs";

await drive("read-flow", "http://localhost:4380", async ({ open, ok, snap }) => {
  let page = await open("", { intro: true });
  await page.locator('[data-intro-layer="0"]').waitFor({ state: "attached" });
  await page.waitForURL(/#\/intro$/);
  ok("처음 온 사람에게 소개가 나온다", true);

  page = await open("#/books");
  const search = async (q) => { await page.getByRole("button", { name: "검색 열기" }).click(); await page.getByLabel("검색어").fill(q); };
  await search("베들레헴");
  await page.locator("[data-search-node]").filter({ hasText: "베들레헴" }).first().waitFor();
  ok("장소를 이름으로 찾는다", true);
  await page.getByRole("button", { name: "검색 닫기" }).click();
  await search("태초에 하나님이");
  await page.locator("[data-search-verse]").first().click();
  await page.locator("[data-verse-highlight]").waitFor();
  ok("구절을 찾아 누르면 본문의 그 절이 표시된다", (await page.locator("[data-verse-highlight]").innerText()).includes("태초에") && (await page.locator("[data-verse-id]").count()) === 31);
  await snap("1-reader");
  await page.locator("[data-read-toggle]").click();
  await page.reload();
  await page.locator('[data-read-toggle="on"]').waitFor();
  ok("읽음 표시가 새로 고쳐도 남는다", true);
  await page.getByRole("button", { name: "다음 장 →" }).click();
  await page.getByText("창세기 2장", { exact: true }).waitFor();
  await page.locator("[data-verse-id]").first().waitFor();
  ok("다음 장으로 넘어간다", true);

  await page.getByRole("button", { name: "책 정보" }).click();
  await page.getByRole("button", { name: "출애굽기 →" }).waitFor();
  ok("책 정보에서 다음 책으로 갈 수 있다", true);
  await snap("2-book");
  await page.getByRole("button", { name: "단어 분포" }).click();
  await page.getByTitle(/^\d+회$/).first().waitFor();
  ok("단어 분포가 나온다", (await page.getByTitle(/^\d+회$/).count()) > 10);

  page = await open("#/stats");
  await page.getByRole("heading", { name: "성경 통계" }).waitFor();
  await page.getByText("66", { exact: true }).first().waitFor();
  ok("통계에 책 66권이 나온다", true);
  await snap("3-stats");
  page = await open("#/topics");
  await page.getByRole("heading", { name: "주제별 성구" }).waitFor();
  ok("주제별 성구가 나온다", (await page.getByRole("button").count()) > 10);
  page = await open("#/timeline");
  await page.locator("[data-canon-person]").first().waitFor();
  ok("통사 연표에 시대 여덟이 있다", (await page.locator("[data-era-section]").count()) >= 8);
  await snap("4-canon");

  await checkHeader({ open, ok, snap });
});

// 머리글: 좁은 폭에서도 리본 글자가 한 줄로 온전하고 단추가 화면 안에서 겹치지 않는다
async function checkHeader({ open, ok, snap }) {
  const page = await open("#/");
  const title = page.getByRole("button", { name: "대문으로 — BibleMap" });
  const ribbons = page.locator("header button.pressable");
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await Promise.all(document.querySelector("header").getAnimations({ subtree: true }).map((a) => a.finished));
  });
  const measure = () => page.evaluate(() => {
    const rect = (e) => e.getBoundingClientRect();
    const header = document.querySelector("header"), buttons = [...header.querySelectorAll("button")];
    const ribbons = [...header.querySelectorAll("button.pressable")].map((b) => {
      const range = document.createRange();
      range.selectNodeContents([...b.childNodes].find((n) => n.nodeType === Node.TEXT_NODE));
      const lines = [...range.getClientRects()], box = rect(b);
      return { label: b.textContent, lines: lines.length, inside: lines.every((l) => l.left >= box.left - 0.5 && l.right <= box.right + 0.5 && l.top >= Math.max(box.top, 0) - 0.5 && l.bottom <= box.bottom + 0.5) };
    });
    const boxes = buttons.map((b) => ({ name: b.getAttribute("aria-label") || b.textContent, ...rect(b).toJSON() }));
    const outside = boxes.filter((b) => b.left < -0.5 || b.right > innerWidth + 0.5).map((b) => b.name);
    const overlap = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5).map((b) => `${a.name}×${b.name}`));
    // 표제의 'BibleMap' 은 'Bible' 과 'Map' 두 조각이다
    const bible = [...header.querySelectorAll("span")].find((e) => e.textContent === "Bible").parentElement;
    const word = rect(bible), owner = rect(bible.closest("button"));
    const wordShown = word.width > 0;
    const wordWhole = wordShown && new Set([...bible.children].map((c) => rect(c).top)).size === 1 && word.left >= owner.left - 0.5 && word.right <= owner.right + 0.5 && word.right <= innerWidth;
    return { ribbons, outside, overlap, wordShown, wordWhole };
  });

  // 그 폭으로 처음 여는 것처럼 새로 읽는다. 앱이 뜨는 중에 폭을 바꾸거나 같은 문서에서 주소만 바꾸면 앞 화면의 상태가 남는다
  const visit = async (hash) => {
    await page.goto(new URL(hash, page.url()).href);
    await page.reload();
    await page.locator(`header button[aria-current="page"]`).waitFor();
    await settle();
  };

  for (const width of [320, 360, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const hash of ["#/", "#/books", "#/tours"]) {
      await visit(hash);
      const m = await measure();
      const at = `머리글 ${width}px ${hash}`;
      ok(`${at}: 리본 글자가 한 줄로 온전하다`, m.ribbons.length === 3 && m.ribbons.every((r) => r.lines === 1 && r.inside), JSON.stringify(m.ribbons));
      ok(`${at}: 단추가 화면 안에서 겹치지 않는다`, m.outside.length === 0 && m.overlap.length === 0, JSON.stringify([m.outside, m.overlap]));
      ok(`${at}: BibleMap 글자가 ${width >= 360 ? "온전히 보인다" : "숨는다"}`, width >= 360 ? m.wordWhole : !m.wordShown);
    }
    if (width <= 360) {
      for (const theme of ["dark", "light"]) {
        await visit("#/");
        if ((await page.evaluate(() => document.documentElement.dataset.theme || "dark")) !== theme) await page.getByRole("button", { name: /테마로 전환$/ }).click();
        await settle();
        await snap(`5-header-${width}-${theme}`, page);
      }
      await page.getByRole("button", { name: "다크 테마로 전환" }).click();
    }
    if (width === 320) {
      await visit("#/books");
      await title.click();
      await page.waitForURL(/#\/$/);
      ok("320px: 나침반만 남은 표제를 누르면 대문으로 간다", true);
    }
    if (width === 360) {
      await visit("#/");
      for (const [label, url] of [["성경책", /#\/books$/], ["투어", /#\/tours$/], ["인물", /#\/$/]]) {
        await ribbons.filter({ hasText: label }).click();
        await page.waitForURL(url);
        ok(`360px: 「${label}」 리본을 누르면 그 부로 간다`, true);
      }
    }
  }

  const desktop = await page.evaluate(() => {
    const header = document.querySelector("header"), ribbon = header.querySelector("button.pressable");
    return [getComputedStyle(header).padding, getComputedStyle(ribbon).padding, getComputedStyle(ribbon.parentElement).gap, getComputedStyle(ribbon.parentElement).marginRight].join(" | ");
  });
  ok("1280px: 머리글과 리본의 여백이 넓은 화면 값 그대로다", desktop === "0px 16px 0px 24px | 0px 11px 9px | 8px | 14px", desktop);
}
