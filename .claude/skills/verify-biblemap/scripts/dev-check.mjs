// 이미 떠 있는 dev 에서 핵심 흐름을 써 본다: 앱과 그래프 DB → 인물의 여정과 지도 → 이야기 여행 → 검색과 본문.
// Catalyst 자동 진행이 dev 배포 뒤 합격을 정하는 명령이다. 앱이 꺼졌거나 흐름이 깨지면 1 로 끝난다. 서버에 남기는 것이 없다.
// 사용:  node .claude/skills/verify-biblemap/scripts/dev-check.mjs [--base http://localhost:8082] [--out <캡처 폴더>]
import { drive, playTour, walkJourney } from "./lib.mjs";

await drive("dev-check", "http://localhost:8082", async ({ BASE, open, ok, snap }) => {
  const health = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(10_000) });
  const body = await health.json();
  ok("앱과 그래프 DB 가 답한다", health.ok && body.app === "biblemap" && body.neo4j === "ok", `HTTP ${health.status}`);

  let page = await open("#/");
  await page.getByRole("button", { name: /다윗/ }).first().click();
  await page.waitForURL(/#\/person\/david\/intro$/);
  await page.getByRole("button", { name: "여정", exact: true }).click();
  await walkJourney(page, ok, "다윗");
  await snap("1-map");

  page = await open("#/tour/gospel-of-jesus");
  await playTour(page, ok, "예수의 투어");
  await page.getByRole("button", { name: "다음 정차지" }).click();
  await page.getByText(/^2\/\d+$/).waitFor();
  ok("다음 장면으로 넘어간다", true);
  await snap("2-tour");

  page = await open("#/books");
  await page.getByRole("button", { name: "검색 열기" }).click();
  await page.getByLabel("검색어").fill("태초에 하나님이");
  await page.locator("[data-search-verse]").first().click();
  await page.locator("[data-verse-highlight]").waitFor();
  ok("구절을 찾아 본문을 연다", (await page.locator("[data-verse-highlight]").innerText()).includes("태초에"));
  await snap("3-reader");
});
