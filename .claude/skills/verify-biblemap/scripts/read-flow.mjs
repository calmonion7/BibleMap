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
});
