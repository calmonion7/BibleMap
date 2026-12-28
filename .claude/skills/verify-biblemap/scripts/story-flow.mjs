// 이야기(테마 투어): 목록 → 투어마다 첫 장면 → 앞뒤로 넘기기 → 움직이는 장면 → 끝내기 → 연표, 폰.
// 사용:  node .claude/skills/verify-biblemap/scripts/story-flow.mjs --base http://localhost:4380 --out <캡처 폴더>
import { drive, playTour } from "./lib.mjs";

await drive("story-flow", "http://localhost:4380", async ({ BASE, open, ok, snap }) => {
  let page = await open("#/tours");
  const cards = page.getByRole("button", { name: /정차지 \d+곳/ });
  await cards.first().waitFor();
  const tours = await (await page.request.get(`${BASE}/api/tours`)).json();
  ok("목록의 카드 수가 투어 수와 같다", tours.length >= 9 && (await cards.count()) === tours.length, `${tours.length}개`);
  await snap("1-tours");

  for (const t of tours) {
    page = await open(`#/tour/${t.id}`);
    await playTour(page, ok, t.title);
    if (t.id === "david-united-kingdom") {
      const seq = (n) => page.getByText(new RegExp(`^${n}/\\d+$`)).waitFor();
      const next = page.getByRole("button", { name: "다음 정차지" });
      await page.getByRole("button", { name: "일시정지" }).click();
      await next.click(); await seq(2);
      await page.getByRole("button", { name: "이전 정차지" }).click(); await seq(1);
      ok("멈춘 채 앞뒤로 넘긴다", await page.getByRole("button", { name: "재생", exact: true }).isVisible());
      // 움직이는 장면(SVG 애니)이 있는 첫 정차지까지 간다
      const frame = page.locator("[data-sketch-panel] iframe");
      for (let n = 2; n <= t.stopCount; n++) {
        await page.locator("[data-sketch-panel] :is(svg path, iframe)").first().waitFor({ state: "attached" });
        if (await frame.count()) break;
        await next.click(); await seq(n);
      }
      const lines = frame.contentFrame().locator("svg path");
      await lines.first().waitFor({ state: "attached" });
      ok("움직이는 장면이 그려진다", (await lines.count()) > 20, `선 ${await lines.count()}개`);
      await snap("2-scene");
      await page.getByRole("button", { name: "재생 종료" }).click();
      await page.getByRole("button", { name: "투어 재생" }).waitFor();
      ok("끝내면 다시 재생할 수 있다", true);
      await page.getByRole("button", { name: "연표", exact: true }).click();
      await page.getByText(/BC|기원전|\d+년/).filter({ visible: true }).first().waitFor();
      ok("투어의 연표가 나온다", true);
    }
    await page.context().close();
  }

  page = await open("#/tour/gospel-of-jesus", { phone: true });
  await playTour(page, ok, "폰");
  await snap("3-phone");
});
