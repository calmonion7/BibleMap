// 인물과 지도: 인물 고르기 → 소개 → 여정(지도) → 장소 → 연표 → 관계 → 의존 → 족보, 느린 연결의 여정, 신약 인물의 비유·기적, 폰.
// 사용:  node .claude/skills/verify-biblemap/scripts/map-flow.mjs --base http://localhost:4380 --out <캡처 폴더>
import { drive, walkJourney } from "./lib.mjs";

await drive("map-flow", "http://localhost:4380", async ({ open, ok, snap }) => {
  let page = await open("#/");
  const tab = (name) => page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("heading", { name: "성경 인물 탐험" }).waitFor();
  await page.getByRole("button", { name: /아브라함/ }).first().click();
  await page.waitForURL(/#\/person\/abraham\/intro$/);
  await page.getByRole("heading", { name: /아브라함/ }).first().waitFor();
  ok("인물을 고르면 소개가 나온다", true);
  await snap("1-intro");

  await tab("여정");
  const place = await walkJourney(page, ok, "아브라함");
  await snap("2-map");
  await page.locator("[data-open-place]").first().click();
  await page.locator(`[data-place-view="${place}"]`).waitFor();
  ok("장소 화면에 그곳의 인물과 사건이 있다", (await page.locator("[data-place-person]").count()) > 0 && (await page.locator("[data-place-event]").count()) > 0);
  await snap("3-place");
  await page.goBack();

  await tab("연표");
  await page.waitForURL(/#\/person\/abraham\/timeline$/);
  const years = page.getByText(/BC|기원전|\d+년/).filter({ visible: true });
  await years.first().waitFor();
  ok("연표에 연도와 사건이 나온다", (await years.count()) > 5);
  await snap("4-timeline");
  await tab("관계");
  await page.getByRole("heading", { name: "아브라함의 관계" }).waitFor();
  await page.getByRole("button", { name: /이삭/ }).first().waitFor();
  ok("관계에 사라와 이삭이 있다", (await page.getByText(/^사라/).count()) > 0);
  await snap("5-relations");
  await tab("의존");
  await page.getByText(/\d+%/).filter({ visible: true }).first().waitFor();
  ok("하나님 의존도가 숫자로 나온다", true);
  await tab("족보");
  await page.waitForURL(/#\/family\//);
  await page.getByRole("button", { name: /이삭/ }).first().waitFor();
  ok("족보에 아들 이삭과 아버지 데라가 있다", await page.getByRole("button", { name: /데라/ }).first().isVisible());
  await snap("6-family");

  // 느린 연결: 인물의 장소 응답을 잡아 두었다가, 목록에서 장소를 고른 뒤에 보낸다
  page = await open("#/");
  let release;
  const held = new Promise((r) => { release = r; }), places = /\/node\/[^/?]+\/places(\?|$)/;
  await page.route(places, async (route) => { await held; await route.continue(); });
  await page.getByRole("button", { name: /다윗/ }).first().click();
  await tab("여정");
  await walkJourney(page, ok, "다윗", async () => {
    const arrived = page.waitForResponse(places);
    release();
    await arrived;
    await page.waitForTimeout(1500); // 응답을 받고 움직이는 지도가 멈출 때까지
  });
  ok("장소 응답이 늦게 와도 고른 장소가 그대로 가운데에 있다", true);
  await snap("7-late-places");

  page = await open("#/person/jesus");
  await page.getByText("예수의 여정", { exact: true }).waitFor();
  await page.getByRole("button", { name: "비유·기적" }).click();
  await page.getByText(/위치 없는 비유 \d+건/).waitFor();
  ok("신약 인물의 지도에서 비유·기적을 켠다", true);
  await snap("8-parables");

  page = await open("#/person/paul", { phone: true });
  await page.getByText("바울의 여정", { exact: true }).waitFor();
  ok("폰에서 여정 목록이 지도 아래에 나온다", (await page.locator("canvas.maplibregl-canvas").isVisible()) && (await page.locator("[data-open-place]").count()) > 5);
  await snap("9-phone");
});
