<<<<<<< HEAD
// 인물과 지도: 인물 고르기 → 소개 → 여정(지도) → 장소 → 연표 → 관계 → 의존 → 족보, 느린 연결의 여정, 신약 인물의 비유·기적과 겹친 표시, 폰, 눕힌 폰의 투어 재생, 소개·개요를 본 뒤 여는 여정, 장소를 골라 둔 채 떠났다가 돌아오기.
=======
// 인물과 지도: 인물 고르기 → 소개 → 여정(지도) → 장소 → 연표 → 관계 → 의존 → 족보, 느린 연결의 여정, 신약 인물의 비유·기적과 겹친 표시, 폰, 소개·개요를 본 뒤 여는 여정, 장소를 골라 둔 채 떠났다가 돌아오기, 지도에 나오는 모든 장소의 장소 화면.
>>>>>>> refs/pipeline/main
// 사용:  node .claude/skills/verify-biblemap/scripts/map-flow.mjs --base http://localhost:4380 --out <캡처 폴더>
import { drive, inTurn, walkJourney } from "./lib.mjs";

/** 고른 장소의 표시가 보이는 지도 가운데에 멈춰 있는지 본다. sheet 는 지도 아래쪽을 덮은 것의 높이로, 고른 장소는 그 절반만큼 위에 온다 */
async function stopAtCenter(page, sheet = 0) {
  const canvas = page.locator("canvas.maplibregl-canvas");
  // 두 번 이어서 손가락 모양이어야 한다. 지나가는 표시가 아니라 멈춘 지도의 표시를 보려는 것이다
  let hand = 0, x = 0, y = 0;
  for (let i = 0; i < 60 && hand < 2; i++) {
    await page.waitForTimeout(500);
    const box = await canvas.boundingBox();
    x = box.x + box.width / 2; y = box.y + box.height / 2 - sheet / 2;
    await page.mouse.move(x + 60, y + 60); await page.mouse.move(x, y);
    hand = (await canvas.evaluate((c) => c.style.cursor === "pointer")) ? hand + 1 : 0;
  }
  return { found: hand === 2, x, y };
}

/** 예수의 지도에서 비유·기적을 켜고, 목록에서 고른 가버나움(비유·기적과 장소, 여정 번호가 겹친 곳)을 누른다. 안내 창이 멈춘 뒤 창마다의 글과 자리를 돌려준다 */
async function tapOverlap(page, ok, where, { phone = false } = {}) {
  const popups = page.locator(".maplibregl-popup");
  await page.locator('[data-open-place="authored-place-capernaum"]').first().locator("xpath=../..").click({ position: { x: 5, y: 5 } });
  // 세운 폰은 여정 목록(화면 높이의 42%)이 지도 아래쪽을 덮는다
  const { found, x, y } = await stopAtCenter(page, phone ? page.viewportSize().height * 0.42 : 0);
  ok(`${where}: 가버나움의 표시가 보이는 지도 가운데에 있다`, found);
  await page.mouse.click(x, y);
  await popups.first().waitFor();
  const read = () => popups.evaluateAll((els) => els.map((e) => { const { top, bottom, left, right } = e.getBoundingClientRect(); return { text: e.innerText, top, bottom, left, right }; }));
  let seen = await read();
  for (let i = 0, still = 0; i < 50 && still < 3; i++) {
    await page.waitForTimeout(200);
    const now = await read();
    still = JSON.stringify(now) === JSON.stringify(seen) ? still + 1 : 0;
    seen = now;
  }
  ok(`${where}: 겹친 표시를 누르면 비유·기적 안내 창 하나만 뜬다`, seen.length === 1 && /✨ 기적|📜 비유/.test(seen[0].text), `창 ${seen.length}개: ${seen.map((p) => p.text.split("\n").slice(0, 2).join(" ")).join(" / ")}`);
  const sheet = await page.locator("[data-node-sheet-open]").getAttribute("data-node-sheet-open");
  ok(`${where}: 겹친 표시를 눌러도 장소 상세 시트가 올라오지 않는다`, sheet === "false", `data-node-sheet-open=${sheet}`);
  return seen;
}

await drive("map-flow", "http://localhost:4380", async ({ BASE, open, ok, snap }) => {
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
  await page.context().close();
  page = await open("#/", { worker: false });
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

  await page.context().close();
  page = await open("#/person/jesus");
  await page.getByText("예수의 여정", { exact: true }).waitFor();
  await page.getByRole("button", { name: "비유·기적" }).click();
  await page.getByText(/위치 없는 비유 \d+건/).waitFor();
  ok("신약 인물의 지도에서 비유·기적을 켠다", true);
  await snap("8-parables");
  await tapOverlap(page, ok, "컴퓨터");
  await snap("8-parables-overlap");
  await page.locator(".maplibregl-popup", { hasText: /✨ 기적|📜 비유/ }).locator("[data-open-place]").click();
  await page.locator('[data-place-view="authored-place-capernaum"]').waitFor();
  ok("비유·기적 안내 창의 「이 장소 보기」를 누르면 그 장소가 열린다", true);

  await page.context().close();
  page = await open("#/person/paul", { phone: true });
  await page.getByText("바울의 여정", { exact: true }).waitFor();
  ok("폰에서 여정 목록이 지도 아래에 나온다", (await page.locator("canvas.maplibregl-canvas").isVisible()) && (await page.locator("[data-open-place]").count()) > 5);
  await snap("9-phone");

  // 폰을 돌리면 여정 목록은 지도 왼쪽(눕힘)과 아래(세움)를 오가고, 재생 중에는 없다. 그동안 지도는 새로 만들어지지 않는다
  await page.context().close();
  page = await open("#/tour/gospel-of-jesus", { phone: true });
  const lists = page.getByText(/^사건 \d+개 · 📖/), canvas = page.locator("canvas.maplibregl-canvas");
  await lists.waitFor();
  await canvas.evaluate((c) => { c.dataset.first = "yes"; });
  // 돌리는 순간 목록이 새로 그려진다. 세고 나서 따로 재면 사라진 목록을 재므로, 붙어 있는 것만 한 번에 세고 잰다
  const listAt = () => lists.evaluateAll((els) => {
    const here = els.filter((el) => el.isConnected);
    if (here.length !== 1) return `목록 ${here.length}개`;
    const list = here[0].parentElement.parentElement.parentElement.parentElement.getBoundingClientRect(), map = document.querySelector("canvas.maplibregl-canvas").getBoundingClientRect();
    return list.right <= map.x ? "왼쪽" : list.x === map.x && list.y > map.y ? "아래" : `목록 ${JSON.stringify(list)} · 지도 ${JSON.stringify(map)}`;
  });
  const becomes = async (what, want) => {
    for (let i = 0; i < 20 && (await listAt()) !== want; i++) await page.waitForTimeout(250);
    ok(what, (await listAt()) === want, await listAt());
  };
  await page.setViewportSize({ width: 640, height: 360 });
  await becomes("폰을 눕히면 여정 목록 하나가 지도 왼쪽에 있다", "왼쪽");
  await snap("9-phone-landscape");
  await page.locator("[data-open-place]").nth(3).locator("xpath=../..").click({ position: { x: 5, y: 5 } });
  ok("눕힌 폰에서 고른 장소가 지도 한가운데에 있다", (await stopAtCenter(page)).found);
  await page.getByRole("button", { name: "투어 재생" }).click();
  await becomes("눕힌 폰에서 투어를 재생하는 동안에는 여정 목록이 없다", "목록 0개");
  await page.getByRole("button", { name: "재생 종료" }).click();
  await becomes("눕힌 폰에서 재생을 끝내면 여정 목록 하나가 지도 왼쪽에 다시 있다", "왼쪽");
  // 목록이 다시 나타나 지도 폭이 바뀐다. 그때 움직인 지도도 바뀐 폭의 가운데에 맞아야 한다
  ok("눕힌 폰에서 재생을 끝내면 앞서 고른 장소가 다시 지도 한가운데에 있다", (await stopAtCenter(page)).found);
  await page.setViewportSize({ width: 390, height: 844 });
  await becomes("폰을 다시 세우면 여정 목록 하나가 지도 아래에 있다", "아래");
  // 여정 목록이 옮겨 가면 고른 장소도 바뀐 「보이는 지도」의 가운데로 따라온다. 폭 768px 를 넘는 폰은 다른 기준으로 목록이 옮겨 가므로 따로 본다
  ok("폰을 다시 세우면 앞서 고른 장소가 여정 목록 위쪽 지도의 가운데에 있다", (await stopAtCenter(page, 844 * 0.42)).found);
  for (const [width, height] of [[844, 390], [390, 844], [640, 360], [360, 640]]) {
    const landscape = width > height;
    await page.setViewportSize({ width, height });
    await becomes(`폰을 ${width}×${height} 로 돌리면 여정 목록 하나가 지도 ${landscape ? "왼쪽" : "아래"}에 있다`, landscape ? "왼쪽" : "아래");
    ok(`폰을 ${width}×${height} 로 돌려도 고른 장소가 보이는 지도의 가운데에 있다`, (await stopAtCenter(page, landscape ? 0 : height * 0.42)).found);
  }
  await snap("9-phone-turned");
  ok("폰을 돌리고 재생해도 지도가 새로 만들어지지 않는다", (await canvas.getAttribute("data-first")) === "yes");
  await page.context().close();

  // 폰은 눕히든 세우든 지도 폭이 좁다. 지도 위의 두 단추가 서로 덮지 않는다
  const buttonsApart = async ([width, height]) => {
    const page = await open("#/tour/gospel-of-jesus", { phone: true });
    await page.setViewportSize({ width, height });
    await page.reload();
    const pm = await page.getByRole("button", { name: "비유·기적" }).boundingBox(), play = await page.getByRole("button", { name: "투어 재생" }).boundingBox(), map = await page.locator("canvas.maplibregl-canvas").boundingBox();
    ok(`폰 ${width}×${height}: 「투어 재생」이 「비유·기적」을 덮지 않고 지도 안에 있다`, pm.x + pm.width <= play.x && play.x + play.width <= map.x + map.width, `비유·기적 오른쪽 끝 ${pm.x + pm.width} · 투어 재생 ${play.x}~${play.x + play.width} · 지도 오른쪽 끝 ${map.x + map.width}`);
    await snap(`9-phone-buttons-${width}`, page);
  };

  // 장소를 고르지 않은 전체 보기도 폰을 세우면 보이는 지도의 가운데를 지킨다. 눕혔을 때 표시가 있던 자리가 세운 뒤에도 같은 자리인지 본다
  const wholeViewTurns = async () => {
    const page = await open("#/tour/gospel-of-jesus", { phone: true });
    await page.setViewportSize({ width: 640, height: 360 });
    await page.reload();
    const canvas = page.locator("canvas.maplibregl-canvas"), list = page.getByText(/^사건 \d+개 · 📖/);
    /** 보이는 지도의 가운데에서 [dx, dy] 만큼 떨어진 자리들 가운데 표시가 있는 곳 */
    const marksAt = async (points, sheet) => {
      const box = await canvas.boundingBox(), hits = [];
      for (const [dx, dy] of points) {
        await page.mouse.move(box.x + 5, 5); await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 - sheet / 2 + dy);
        if (await canvas.evaluate((c) => c.style.cursor === "pointer")) hits.push([dx, dy]);
      }
      return hits;
    };
    const grid = [];
    for (let dx = -120; dx <= 120; dx += 8) for (let dy = -64; dy <= 64; dy += 8) grid.push([dx, dy]);
    await list.waitFor();
    await page.waitForTimeout(2000); // 전체 맞춤이 멈출 때까지
    const hits = await marksAt(grid, 0), has = (x, y) => hits.some(([a, b]) => a === x && b === y);
    // 표시의 가장자리는 1px 에도 갈리므로 사방이 다 표시인 안쪽만 견준다
    const inner = hits.filter(([x, y]) => has(x - 8, y) && has(x + 8, y) && has(x, y - 8) && has(x, y + 8));
    await page.setViewportSize({ width: 360, height: 640 });
    await page.waitForTimeout(1500); // 목록이 아래로 옮겨 가고 지도가 멈출 때까지
    const kept = await marksAt(inner, 640 * 0.42);
    ok("장소를 고르지 않고 폰을 세워도 눕혔을 때 가운데 있던 표시들이 여정 목록 위에 그대로 있다", inner.length > 3 && kept.length === inner.length, `눕혔을 때 ${inner.length}곳 · 세운 뒤 ${kept.length}곳`);
    await snap("9-phone-turned-all", page);
  };

  /** 보이는 지도의 가운데에서 가로 ±160, 세로 ±110 안에 표시가 있는 자리들. 점이 많아 마우스를 옮기지 않고 지도에 바로 알린다 */
  const marks = (page, covered = 0) => page.locator("canvas.maplibregl-canvas").evaluate((c, covered) => {
    const box = c.getBoundingClientRect(), hits = [];
    const move = (clientX, clientY) => c.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX, clientY }));
    for (let dx = -160; dx <= 160; dx += 4) for (let dy = -110; dy <= 110; dy += 4) {
      move(box.x + 1, box.y + 1); move(box.x + box.width / 2 + dx, box.y + (box.height - covered) / 2 + dy);
      if (c.style.cursor === "pointer") hits.push(`${dx},${dy}`);
    }
    return hits;
  }, covered);
  // 표시의 가장자리는 1px 에도 갈리므로 사방이 다 표시인 안쪽만 견준다
  const inner = (hits) => hits.filter((h) => { const [x, y] = h.split(",").map(Number); return [[x - 4, y], [x + 4, y], [x, y - 4], [x, y + 4]].every((n) => hits.includes(n.join(","))); });
  const kept = (want, got) => want.filter((h) => got.includes(h)).length;
  /** 세운 폰에서 여정 목록(화면 높이의 42%)이 지도 아래쪽을 덮은 높이. 눕힌 폰은 목록이 왼쪽이라 0 */
  const coveredAt = ({ width, height }) => (width > height ? 0 : height * 0.42);

  /** 지도의 시계를 늦추거나 멈출 수 있게 한다. 다음에 열 때부터 듣는다. 돌려준 함수에 빠르기(1 이 보통, 0 은 멈춤)를 준다 */
  const slowable = async (page) => {
    await page.addInitScript(() => {
      const real = performance.now.bind(performance);
      let speed = 1, at = 0, from = 0;
      performance.now = () => at + (real() - from) * speed;
      window.clockSpeed = (to) => { at = performance.now(); from = real(); speed = to; };
    });
    return (speed) => page.evaluate((to) => window.clockSpeed(to), speed);
  };
  // 지도가 움직이는 도중에 목록 자리나 창 높이가 바뀌어도, 멈춘 뒤에 바뀐 것과 같은 곳에 멈춘다. 도중에 확실히 걸리게 그때만 시계를 늦춘다
  const whileMoving = async (what, shot, { start, change, size = { width: 640, height: 360 }, sheet = 0 }) => {
    const page = await open("#/tour/gospel-of-jesus", { phone: true }), clock = await slowable(page);
    /** 처음부터 해서 바꾸기 바로 전과 다 멈춘 뒤의 표시 자리를 돌려준다 */
    const run = async (speed) => {
      await page.setViewportSize(size);
      await page.reload();
      await page.getByRole("button", { name: "투어 재생" }).waitFor();
      await page.waitForTimeout(2000); // 지도가 뜨고 첫 맞춤이 멈출 때까지
      await start(page, () => clock(speed));
      await page.waitForTimeout(1500);
      const before = await marks(page, coveredAt(size));
      await change(page);
      await clock(1);
      await page.waitForTimeout(2000);
      return { before, after: await marks(page, sheet) };
    };
    const still = await run(1), moving = await run(0.03);
    const stop = inner(still.before), want = inner(still.after);
    ok(`${what}: 지도가 움직이는 도중에 했다`, stop.length > 3 && kept(stop, moving.before) < stop.length, `멈췄을 때 ${stop.length}곳 · 하기 바로 전 ${kept(stop, moving.before)}곳`);
    ok(`${what}: 멈춘 뒤에 한 것과 표시 자리가 같다`, want.length > 3 && kept(want, moving.after) === want.length, `멈춘 뒤에 했을 때 ${want.length}곳 · 도중에 했을 때 ${kept(want, moving.after)}곳`);
    await snap(shot, page);
  };
  const play = (page) => page.getByRole("button", { name: "투어 재생" }).click(), exit = (page) => page.getByRole("button", { name: "재생 종료" }).click();
  // 다른 투어에 갔다가 돌아오면 전체 맞춤이 움직인다
  const wholeView = async (page, slow) => {
    const go = async (tour, title) => { await page.evaluate((to) => { location.hash = to; }, `#/tour/${tour}`); await page.getByText(title, { exact: true }).first().waitFor(); };
    await go("creation-to-flood", "창조에서 홍수까지");
    await page.waitForTimeout(1500);
    await slow();
    await go("gospel-of-jesus", "예수의 생애");
  };
  const moves = [
    ["전체 맞춤 도중 폰을 세우기", "9-moving-turned", { start: wholeView, change: (page) => page.setViewportSize({ width: 360, height: 640 }), sheet: 640 * 0.42 }],
    ["세운 폰에서 전체 맞춤 도중 창 높이만 바꾸기", "9-moving-height", { start: wholeView, change: (page) => page.setViewportSize({ width: 390, height: 700 }), size: { width: 390, height: 844 }, sheet: 700 * 0.42 }],
    ["전체 맞춤 도중 투어를 재생하고 끝내기", "9-moving-play", { start: wholeView, change: async (page) => { await play(page); await exit(page); } }],
    ["재생의 첫 장소로 가는 도중 끝내기", "9-moving-exit", { start: async (page, slow) => { await slow(); await play(page); }, change: exit }],
  ];

  // 장소를 고르지 않고 재생하다가 폰을 돌리고 끝낸다. 끝낸 뒤에는 고른 장소가 없어 다시 맞춰 주는 것이 없으므로, 마지막 장소가 그대로 보이는 지도의 가운데에 있어야 한다
  // quick 은 첫 장소로 가는 도중에 돌리고, 다음 장소로 넘기지 않는다
  const turnsWhilePlaying = async ([width, height], quick = false) => {
    const page = await open("#/tour/gospel-of-jesus", { phone: true });
    await page.setViewportSize({ width, height });
    await page.reload();
    await page.getByRole("button", { name: "투어 재생" }).waitFor();
    await page.waitForTimeout(2000); // 지도가 뜨고 첫 맞춤이 멈출 때까지
    await play(page);
    await page.waitForTimeout(quick ? 80 : 1000);
    await page.setViewportSize({ width: height, height: width });
    await page.waitForTimeout(1000);
    if (!quick) { await page.getByRole("button", { name: "다음 정차지" }).click(); await page.waitForTimeout(1000); }
    await exit(page);
    const { found } = await stopAtCenter(page, width > height ? width * 0.42 : 0);
    ok(`폰 ${width}×${height}: 재생${quick ? "을 누르자마자" : "하다가"} ${height}×${width} 로 돌리고${quick ? "" : " 다음 장소로 넘긴 뒤"} 끝내면 그 장소가 보이는 지도의 가운데에 있다`, found);
    await snap(`9-playing-turned-${width}x${height}${quick ? "-quick" : ""}`, page);
  };
  const turns = [[[360, 640]], [[640, 360]], [[360, 740]], [[390, 844]], [[360, 640], true], [[640, 360], true]];

  // 재생하는 동안 눕힌 폰은 해설 카드(화면 높이의 52%)가 지도 아래쪽을 덮는다. 지금 장소는 카드 위에 남은 지도의 가운데에 있어야 한다
  // 언약의 4세대의 첫 두 장소(우르, 하란)는 서로 멀고 둘레에 다른 표시가 없어, 지도가 다른 높이를 기준으로 하면(640×360 에서 약 18px) 찾지 못한다
  // turnAfter 를 주면 세운 폰에서 재생하고 그만큼(ms) 뒤에 돌린다. 80 이면 첫 장소로 가는 도중이다
  const playsLying = async ([width, height], turnAfter) => {
    const turned = turnAfter != null, covered = height * 0.52;
    const where = `폰 ${width}×${height}${turned ? `(세워서 재생${turnAfter < 400 ? "을 누르자마자" : "하다가"} 돌림)` : ""}`, shot = `9-playing-lying-${width}${turned ? `-${turnAfter}` : ""}`;
    const page = await open("#/tour/patriarchs-covenant", { phone: true });
    if (!turned) { await page.setViewportSize({ width, height }); await page.reload(); }
    await page.getByRole("button", { name: "투어 재생" }).waitFor();
    await page.waitForTimeout(2000); // 지도가 뜨고 첫 맞춤이 멈출 때까지
    await play(page);
    if (turned) { await page.waitForTimeout(turnAfter); await page.setViewportSize({ width, height }); }
    await press(page, "일시정지");
    ok(`${where}: 재생하는 동안 지금 장소가 카드 위에 남은 지도의 가운데에 있다`, (await stopAtCenter(page, covered)).found);
    const first = inner(await look(page)); // 가운데 둘레에는 지금 장소뿐이라 지도 전체의 표시로 견준다
    await snap(shot, page);
    await press(page, "다음 정차지");
    await page.getByText(/^2\/\d+$/).waitFor();
    ok(`${where}: 다음 정차지로 넘겨도 그 장소가 카드 위에 남은 지도의 가운데에 있다`, (await stopAtCenter(page, covered)).found);
    const second = await look(page);
    ok(`${where}: 다음 정차지로 넘기면 지도가 다른 곳으로 간다`, first.length > 3 && kept(first, second) < first.length, `앞 장소에서 ${first.length}곳 · 그대로인 ${kept(first, second)}곳`);
    await snap(`${shot}-next`, page);
  };
  const lying = [[[640, 360]], [[844, 390]], [[844, 390], 1000], [[844, 390], 80]];

  // 세운 폰에서 주소창이 접히거나 펴지면 창 높이만 바뀐다. 여정 목록의 높이도 따라 바뀌므로 지도도 그만큼 맞춰야 한다
  // 이집트는 위아래 30px 안에 다른 표시가 없어, 지도가 옛 높이를 기준으로 남으면(약 30px) 찾지 못한다
  const NAZARETH = 0, BETHLEHEM = 3, EGYPT = 6, TALL = { width: 390, height: 844 }, LOW = { width: 390, height: 700 };
  const tour = async () => {
    const page = await open("#/tour/gospel-of-jesus", { phone: true });
    await page.getByText(/^사건 \d+개 · 📖/).waitFor();
    await page.waitForTimeout(2000); // 지도가 뜨고 첫 맞춤이 멈출 때까지
    return page;
  };
  const row = (page, n) => page.locator("[data-open-place]").nth(n).locator("xpath=../..");
  const pick = async (page, n) => { await row(page, n).click({ position: { x: 5, y: 5 } }); await page.waitForTimeout(1000); };
  const heightChanges = async () => {
    const page = await tour();
    await pick(page, EGYPT);
    const centered = async (what, size) => ok(`세운 폰에서 ${what} 고른 장소가 보이는 지도의 가운데에 있다`, (await stopAtCenter(page, coveredAt(size))).found);
    await page.setViewportSize(LOW);
    await centered("창 높이만 줄어도", LOW);
    await snap("9-height-low", page);
    await page.setViewportSize(TALL);
    await centered("창 높이가 다시 늘어도", TALL);
    for (const height of [815, 786, 757, 728, 700]) { await page.setViewportSize({ width: 390, height }); await page.waitForTimeout(50); }
    await centered("창 높이가 잇달아 바뀌어도", LOW);
  };
  const heightThenPick = async () => {
    const page = await tour();
    await pick(page, NAZARETH);
    // 창 높이가 바뀐 바로 뒤(지도를 맞추려고 기다리는 동안)에 고른다. 지도는 바뀐 크기를 다음에 그릴 때에야 따라오므로, 그보다 먼저인 resize 에서 바로 누른다
    await row(page, EGYPT).evaluate((el) => addEventListener("resize", () => el.click(), { once: true }));
    await page.setViewportSize(LOW);
    ok("세운 폰에서 창 높이가 바뀐 바로 뒤에 다른 장소를 골라도 그 장소가 보이는 지도의 가운데에 있다", (await stopAtCenter(page, coveredAt(LOW))).found);
  };
  // 고른 장소를 두고 손으로 지도를 밀어 다른 곳을 본다. 창 높이는 다 민 뒤나 미는 도중에 바뀐다
  const heightAfterDrag = async () => {
    const drag = async (during, uneven = false) => {
      const page = await tour();
      // 화면 배율이 정수가 아닌 폰은 지도의 높이가 소수다. 여기서는 배율을 바꿔도 정수로 나와, 화면 높이를 조금 줄여 흉내 낸다
      if (uneven) await page.evaluate(() => { document.querySelector("#root").firstElementChild.style.height = "calc(100dvh - 0.515625px)"; });
      await pick(page, BETHLEHEM);
      const picked = await marks(page, coveredAt(TALL));
      const to = async (from, until) => { for (let d = from; d <= until; d += 10) { await page.mouse.move(200 - d, 260 + d / 2); await page.waitForTimeout(30); } };
      await page.mouse.move(200, 260); await page.mouse.down();
      await to(10, 40);
      if (during) { await page.setViewportSize(LOW); await page.waitForTimeout(600); }
      await to(50, 80);
      await page.waitForTimeout(300); // 손을 멈췄다가 떼어 지도가 미끄러지지 않게 한다
      await page.mouse.up();
      await page.waitForTimeout(600);
      const dragged = during ? null : await marks(page, coveredAt(TALL));
      if (!during) await page.setViewportSize(LOW);
      await page.waitForTimeout(1000);
      const after = await marks(page, coveredAt(LOW));
      await snap(`9-height-drag${during ? "-during" : uneven ? "-uneven" : ""}`, page);
      return { picked, dragged, after };
    };
    const [still, moving, uneven] = await Promise.all([drag(false), drag(true), drag(false, true)]);
    const want = inner(still.dragged);
    ok("세운 폰에서 지도를 손으로 민 뒤 창 높이가 바뀌면 고른 장소로 돌아가지 않고 보던 곳이 그대로 있다", want.length > 3 && kept(want, still.picked) < want.length && kept(want, still.after) === want.length, `민 뒤 ${want.length}곳 · 밀기 전과 같은 ${kept(want, still.picked)}곳 · 높이가 바뀐 뒤 ${kept(want, still.after)}곳`);
    ok("세운 폰에서 지도를 미는 도중에 창 높이가 바뀌어도 밀기가 끊기지 않고, 손을 떼면 보이는 지도에 맞춰진다", want.length > 3 && kept(want, moving.after) === want.length, `민 뒤에 바꿨을 때 ${want.length}곳 · 도중에 바꿨을 때 ${kept(want, moving.after)}곳`);
    ok("지도의 높이가 소수인 세운 폰에서도 지도를 밀면 손을 따라 끝까지 움직인다", want.length > 3 && kept(want, uneven.dragged) === want.length, `높이가 정수일 때 ${want.length}곳 · 소수일 때 ${kept(want, uneven.dragged)}곳`);
  };

  /** 보이는 지도 전체에서 지금 표시가 있는 자리들. 성기게 훑고, 찾은 표시의 둘레만 4px 마다 잰다 */
  const look = (page) => page.locator("canvas.maplibregl-canvas").evaluate((c, covered) => {
    const box = c.getBoundingClientRect(), hits = new Set();
    const move = (clientX, clientY) => c.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX, clientY }));
    const hand = (dx, dy) => { move(box.x + 1, box.y + 1); move(box.x + box.width / 2 + dx, box.y + (box.height - covered) / 2 + dy); return c.style.cursor === "pointer"; };
    const w = Math.floor(box.width / 24) * 12, h = Math.floor((box.height - covered) / 24) * 12;
    for (let x = -w; x <= w; x += 12) for (let y = -h; y <= h; y += 12) {
      if (hand(x, y)) for (let dx = x - 12; dx <= x + 12; dx += 4) for (let dy = y - 12; dy <= y + 12; dy += 4) if (hand(dx, dy)) hits.add(`${dx},${dy}`);
    }
    return [...hits];
  }, coveredAt(page.viewportSize()));
  /** 표시가 나오고 세 번 이어서 같을 때까지 기다려, 멈춘 지도의 표시 자리를 돌려준다 */
  const settled = async (page) => {
    let hits = await look(page);
    for (let i = 0, same = 0; i < 40 && same < 2; i++) {
      await page.waitForTimeout(400);
      const now = await look(page);
      same = now.length && now.join(" ") === hits.join(" ") ? same + 1 : 0;
      hits = now;
    }
    return hits;
  };
  /** 인물의 장소 응답이 온 뒤, 멈춘 지도의 표시 자리 */
  const placed = async (page) => {
    await page.waitForFunction((re) => performance.getEntriesByType("resource").some((e) => new RegExp(re).test(e.name)), places.source);
    return settled(page);
  };
  const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const same = (what, want, got) => ok(what, want.length > 3 && kept(want, got) === want.length, `견줄 곳 ${want.length} · 같은 곳 ${kept(want, got)}`);
  // 소개·개요·연표를 보는 동안 지도는 숨어 있어 크기가 없다. 그동안 온 응답으로 정한 전체 맞춤도, 여정을 열면 바로 연 지도와 같은 자리와 배율이어야 한다
  const hiddenFirst = async (phone) => {
    const where = phone ? "세운 폰" : "컴퓨터", shot = `11-hidden-${phone ? "phone" : "wide"}`;
    const direct = async (hash) => inner(await placed(await open(hash, { phone })));
    const david = inTurn(() => direct("#/person/david")); // 여러 일이 기다리므로 먼저 시작한다
    /** 인물 목록에서 다윗을 골라 소개를 연다 */
    const intro = async (options) => {
      const page = await open("#/", { phone, ...options?.open });
      await options?.before?.(page);
      await page.getByRole("button", { name: /다윗/ }).first().click();
      await page.waitForURL(/#\/person\/david\/intro$/);
      return page;
    };
    /** 투어 목록에서 예수의 생애를 골라 개요를 3초 본다 */
    const overview = async () => {
      const page = await open("#/tours", { phone });
      await page.getByRole("button", { name: /예수의 생애/ }).first().click();
      await page.waitForURL(/#\/tour\/gospel-of-jesus$/);
      await page.waitForTimeout(3000);
      return page;
    };
    /** 재생을 누른 뒤, 다음 장소로 넘어가지 않게 멈춰 두고 잰다 */
    const played = async (page) => { await page.getByRole("button", { name: /^투어 재생/ }).click(); await press(page, "일시정지"); return settled(page); };

    const afterIntro = async () => {
      const page = await intro();
      await page.waitForTimeout(3000);
      await press(page, "여정");
      const whole = await placed(page);
      same(`${where}: 소개를 3초 본 뒤 여정을 열면 바로 연 여정과 표시 자리가 같다`, await david, whole);
      await snap(shot, page);
      // 손으로 옮겨 둔 지도는 탭을 오가도 다시 맞추지 않는다
      const box = await page.locator("canvas.maplibregl-canvas").boundingBox(), x = box.x + box.width / 2, y = box.y + 200;
      await page.mouse.move(x, y); await page.mouse.down();
      for (let d = 10; d <= 80; d += 10) { await page.mouse.move(x - d, y + d / 2); await page.waitForTimeout(30); }
      await page.waitForTimeout(300); // 손을 멈췄다가 떼어 지도가 미끄러지지 않게 한다
      await page.mouse.up();
      const moved = inner(await settled(page));
      await press(page, "연표");
      await page.waitForURL(/#\/person\/david\/timeline$/);
      await page.waitForTimeout(1000);
      await press(page, "여정");
      const back = await settled(page);
      ok(`${where}: 지도를 손으로 민 뒤 연표에 갔다 와도 보던 곳이 그대로다`, moved.length > 3 && kept(moved, whole) < moved.length && kept(moved, back) === moved.length, `민 뒤 ${moved.length}곳 · 밀기 전과 같은 ${kept(moved, whole)}곳 · 돌아온 뒤 ${kept(moved, back)}곳`);
    };
    const straight = async () => {
      const page = await intro();
      await press(page, "여정");
      same(`${where}: 소개에서 곧바로 여정을 열어도 바로 연 여정과 표시 자리가 같다`, await david, await placed(page));
    };
    const lateAnswer = async () => {
      let release;
      const held = new Promise((r) => { release = r; });
      const page = await intro({ open: { worker: false }, before: (page) => page.route(places, async (route) => { await held; await route.continue(); }) });
      await press(page, "여정");
      await page.getByText("다윗의 여정", { exact: true }).waitFor();
      await page.waitForTimeout(1000);
      release();
      same(`${where}: 여정을 연 뒤에 장소 응답이 와도 바로 연 여정과 표시 자리가 같다`, await david, await placed(page));
    };
    // 연결이 끊긴 것으로 한다. 응답이 아예 없으므로 「실패한 요청이 없다」는 단언은 그대로 둔다
    const failedAnswer = async () => {
      const page = await intro({ open: { worker: false }, before: (page) => page.route(places, (route) => route.abort(), { times: 1 }) });
      await page.getByText("장소를 불러오지 못했습니다").waitFor({ state: "attached" });
      await press(page, "관계");
      const arrived = page.waitForResponse(places);
      await page.getByRole("button", { name: "사울 ↗", exact: true }).first().click();
      await arrived;
      await page.getByText("사울의 여정", { exact: true }).waitFor();
      same(`${where}: 장소 응답이 한 번 실패한 뒤 다른 인물을 고르면 그 인물의 여정에 맞는다`, await direct(new URL(page.url()).hash), await settled(page));
    };
    const tours = async () => {
      const page = await open("#/tour/gospel-of-jesus", { phone });
      await page.getByText(/^사건 \d+개 · 📖/).waitFor();
      const whole = inner(await settled(page)), playing = inner(await played(page));
      const viewed = async () => {
        const page = await overview();
        await press(page, "여정");
        same(`${where}: 투어의 개요를 본 뒤 여정을 열면 바로 연 투어와 표시 자리가 같다`, whole, await settled(page));
        await snap(`${shot}-tour`, page);
      };
      const playedThere = async () => {
        const page = await overview();
        const hits = await played(page);
        same(`${where}: 투어의 개요에서 재생하면 여정에서 재생한 것과 표시 자리가 같다`, playing, hits);
        ok(`${where}: 투어의 개요에서 재생하면 첫 장소가 보이는 지도의 가운데에 있다`, inner(hits).includes("0,0"));
        await snap(`${shot}-play`, page);
      };
      await Promise.all([viewed(), playedThere()]);
    };
    await Promise.all([david, ...[afterIntro, straight, lateAnswer, failedAnswer, tours].map(inTurn)]);
  };

  // 여정에서 고른 장소는 다른 탭이나 화면에 갔다가 돌아와도 보이는 지도의 가운데에 있다. 숨은 지도는 작아지므로(400×300), 움직이는 도중에 숨거나 보이게 되면 가운데가 어긋난다
  const pickedThenAway = async (phone) => {
    const where = phone ? "세운 폰" : "컴퓨터", shot = `12-away-${phone ? "phone" : "wide"}`, ZIKLAG = 8;
    /** 투어의 여정을 열고 시계를 멈출 수 있게 한 뒤, 첫 맞춤이 끝나기를 기다린다 */
    const opened = async () => {
      const page = await open("#/tour/gospel-of-jesus", { phone }), clock = await slowable(page);
      await page.reload();
      await page.getByText(/^사건 \d+개 · 📖/).waitFor();
      await settled(page);
      return { page, clock };
    };
    /** 연표에 갔다가 여정으로 돌아온다. there 는 연표에서 할 일 */
    const viaTimeline = async (page, there = async () => {}) => { await press(page, "연표"); await page.waitForURL(/\/timeline$/); await there(); await press(page, "여정"); };
    /** 연표에서 사건을 열었다 닫는다. before 는 닫기 바로 전에 할 일 */
    const peek = async (page, event, before = async () => {}) => {
      await page.getByText(event, { exact: true }).filter({ visible: true }).first().click();
      await page.locator('[data-node-sheet-open="true"]').waitFor();
      await before();
      await page.goBack();
      await page.locator('[data-node-sheet-open="false"]').waitFor();
    };
    // 떠나지 않고 고른 장소가 가운데에 멈춘 지도. 나머지는 이것과 표시 자리를 견준다. 둘레에 표시가 많은 곳을 골라야 다른 장소가 가운데에 온 것과 가려진다
    const stayed = async (page, n, name) => {
      await pick(page, n);
      const hits = inner(await settled(page));
      ok(`${where}: 고른 ${name}이 보이는 지도의 가운데에 있다`, hits.includes("0,0"));
      return hits;
    };
    const bethlehem = inTurn(async () => stayed((await opened()).page, BETHLEHEM, "베들레헴"));
    const ziklag = inTurn(async () => { const page = await open("#/person/david", { phone }); await placed(page); return stayed(page, ZIKLAG, "시글락"); });
    const still = async (what, page, want = bethlehem) => same(`${where}: ${what} 고른 장소가 그대로 가운데에 있다`, await want, await settled(page));
    const onTheWay = async (what, page) => { const now = await look(page), want = await bethlehem; ok(`${where}: ${what} 때 지도는 고른 장소에 있지 않다`, kept(want, now) < want.length, `견줄 곳 ${want.length} · 같은 곳 ${kept(want, now)}`); };

    // 다른 화면에 갔다가 뒤로 오면 지도가 새로 만들어진다
    const comeBack = async (wait) => {
      const { page } = await opened();
      await pick(page, BETHLEHEM);
      await press(page, "개요");
      await press(page, "성경책");
      await page.waitForURL(/#\/books$/);
      await page.goBack();
      await page.waitForURL(/#\/tour\/gospel-of-jesus$/);
      await page.waitForTimeout(wait);
      await press(page, "여정");
      await still(`개요에서 다른 화면에 갔다가 뒤로 와 ${wait ? "2초 뒤에" : "곧바로"} 여정을 열어도`, page);
      await snap(`${shot}-${wait}`, page);
    };
    const leaveMoving = async () => {
      const { page, clock } = await opened();
      await clock(0);
      await pick(page, BETHLEHEM);
      await onTheWay("장소를 고르고 곧바로 연표로 갈", page);
      await viaTimeline(page, async () => { await clock(1); await page.waitForTimeout(1000); }); // 남은 움직임이 연표에 있는 동안 끝날 만큼
      await still("지도가 움직이는 도중에 연표에 갔다 와도", page);
      await snap(`${shot}-moving`, page);
    };
    // 재생하다가 연표로 가면 재생이 끝나고, 숨은 지도가 앞서 고른 장소로 돌아간다. 그 도중에 여정을 연다
    const leavePlaying = async (event) => {
      const { page, clock } = await opened();
      await pick(page, BETHLEHEM);
      await play(page);
      await press(page, "일시정지");
      await page.waitForTimeout(1000); // 첫 장소에 닿을 때까지
      await onTheWay(`재생하다가 연표로 가 ${event ? "사건을 열" : "곧바로 돌아올"}`, page);
      await clock(0);
      await viaTimeline(page, event && (() => peek(page, event)));
      await clock(1);
      await still(`재생하다가 연표에 가 ${event ? "사건을 열었다 닫고" : "곧바로"} 돌아와도 앞서`, page);
    };
    // 인물의 장소 응답을 잡아 두었다가, 연표에 있는 동안이나 여정으로 돌아온 뒤에 보낸다
    const lateAnswer = async (hidden) => {
      const page = await open("#/", { phone, worker: false });
      let release;
      const held = new Promise((r) => { release = r; });
      await page.route(places, async (route) => { await held; await route.continue(); });
      await page.getByRole("button", { name: /다윗/ }).first().click();
      await press(page, "여정");
      await page.getByText("다윗의 여정", { exact: true }).waitFor();
      await row(page, ZIKLAG).click({ position: { x: 5, y: 5 } });
      const answer = async () => { const arrived = page.waitForResponse(places); release(); await arrived; await page.waitForTimeout(500); };
      await viaTimeline(page, hidden ? answer : undefined);
      if (!hidden) await answer();
      await still(`연표에 ${hidden ? "있는 동안" : "갔다 온 뒤에"} 장소 응답이 와도`, page, ziklag);
    };
    // 연표에서 사건을 열었다 닫는 것은 정차지를 고르는 일과 상관없다. 사건의 장소는 고른 곳과 달라야 우연히 맞아 보이지 않는다
    /** 연표에 있는 채로 다른 화면에 갔다가 뒤로 온다 */
    const remake = async (page) => { await press(page, "성경책"); await page.waitForURL(/#\/books$/); await page.goBack(); await page.waitForURL(/\/timeline$/); await page.waitForTimeout(1500); };
    const peekTour = async () => {
      const { page } = await opened();
      await pick(page, BETHLEHEM);
      await viaTimeline(page, async () => { await remake(page); await peek(page, "애굽으로 피신"); });
      await still("연표에서 다른 화면에 갔다가 뒤로 와 사건을 열었다 닫고 여정을 열어도", page);
      await snap(`${shot}-peek`, page);
    };
    // 인물은 사건을 닫을 때 장소를 다시 받는다. late 면 그 응답이 여정을 연 뒤에 온다
    const peekPerson = async ({ remade = false, late = false }) => {
      const page = await open("#/person/david", { phone, worker: false });
      await placed(page);
      await pick(page, ZIKLAG);
      let release = () => {}, arrived;
      await viaTimeline(page, async () => {
        if (remade) await remake(page);
        await peek(page, "다윗이 가드 출신 골리앗을 쓰러뜨림", async () => {
          await page.waitForTimeout(1000); // 사건을 열 때의 응답이 올 때까지
          if (late) { const held = new Promise((r) => { release = r; }); await page.route(places, async (route) => { await held; await route.continue(); }); }
          arrived = page.waitForResponse(places);
        });
        if (!late) await arrived;
      });
      if (late) { await page.waitForTimeout(1000); release(); await arrived; await page.waitForTimeout(500); }
      await still(`인물의 연표에서 ${remade ? "다른 화면에 갔다가 뒤로 와 " : ""}사건을 열었다 닫고 여정을 ${late ? "연 뒤에 장소 응답이 와도" : "열어도"}`, page, ziklag);
    };
    // 다른 인물로 가면 앞 인물에서 고른 장소는 상관없다. 새 여정이 장소보다 늦게 와도 그렇다
    const otherPerson = async () => {
      const page = await open("#/person/david", { phone, worker: false }), david = inner(await placed(page));
      /** 여정 응답을 잡아 둔 채 다른 인물로 가서, 지도가 멈춘 뒤에 보낸다. 앞 인물의 표시가 남아 겹치지 않게 여정이 온 뒤에 잰다 */
      const lateJourney = async (go) => {
        const journey = /\/person\/[^/?]+\/journey(\?|$)/;
        let release;
        const held = new Promise((r) => { release = r; });
        await page.route(journey, async (route) => { await held; await route.continue(); });
        const arrived = page.waitForResponse(places);
        await go();
        await arrived;
        await settled(page);
        const came = page.waitForResponse(journey);
        release();
        await came;
        await page.unroute(journey);
        await page.waitForTimeout(500);
        return settled(page);
      };
      await pick(page, ZIKLAG);
      await press(page, "관계");
      const there = await lateJourney(() => page.getByRole("button", { name: "사울 ↗", exact: true }).first().click());
      const saul = inner(await placed(await open(new URL(page.url()).hash, { phone })));
      same(`${where}: 장소를 고른 채 다른 인물로 가면, 여정이 장소보다 늦게 와도 그 인물의 여정에 맞는다`, saul, there);
      await pick(page, 0);
      const back = await lateJourney(async () => { await page.goBack(); await page.waitForURL(/#\/person\/david\/relations$/); await page.waitForTimeout(1000); await press(page, "여정"); });
      same(`${where}: 장소를 고른 채 앞 인물의 관계로 뒤로 가 여정을 열면, 여정이 장소보다 늦게 와도 그 인물의 여정에 맞는다`, david, back);
    };
    await Promise.all([bethlehem, ziklag, ...[
      () => comeBack(0), () => comeBack(2000), leaveMoving, () => leavePlaying(), () => leavePlaying("동방박사의 경배"), () => lateAnswer(true), () => lateAnswer(false),
      peekTour, () => peekPerson({}), () => peekPerson({ remade: true }), () => peekPerson({ late: true }), otherPerson,
    ].map(inTurn)]);
  };

  // 폰: 안내 창이 여정 목록 뒤로 들어가거나 지도 밖으로 나가지 않고, 긴 글은 창 안에서 끝까지 밀린다
  // 모션을 줄인 폰은 지도가 누른 그 자리에서 바로 옮겨지므로 따로 본다
  // 눕힌 폰은 여정 목록이 지도 왼쪽에 있어, 고른 장소와 안내 창이 지도 전체를 기준으로 한다
  await Promise.all([...[[320, 568], [360, 640], [390, 844], [568, 320], [640, 360]].map((size) => () => buttonsApart(size)), wholeViewTurns, ...moves.map((m) => () => whileMoving(...m)), ...turns.map((t) => () => turnsWhilePlaying(...t)), ...[[360, 640], [390, 844], [360, 640, "모션 줄임"], [640, 360], [640, 360, "모션 줄임"], [844, 390]].map(([width, height, reduced]) => async () => {
    const landscape = width > height;
    const where = `폰 ${width}×${height}${reduced ? ` ${reduced}` : ""}`, shot = `10-phone-overlap-${width}${reduced ? "-reduced" : ""}`;
    const page = await open("#/person/jesus", { phone: true });
    await page.setViewportSize({ width, height });
    // 뜨자마자 크기를 바꾸면 앱이 아직 듣기 전이라 좁은 배치로 남는다. 눕힌 크기는 그 크기로 다시 연다
    if (landscape) await page.reload();
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    const title = page.getByText("예수의 여정", { exact: true });
    await title.waitFor();
    await page.getByRole("button", { name: "비유·기적" }).click();
    await page.getByText(/위치 없는 비유 \d+건/).waitFor();
    if (landscape) {
      const canvas = await page.locator("canvas.maplibregl-canvas").boundingBox(), side = await title.locator("xpath=../../../..").boundingBox();
      ok(`${where}: 여정 목록이 지도 왼쪽에 있다`, side.x + side.width <= canvas.x, `목록 오른쪽 끝 ${side.x + side.width} · 지도 왼쪽 끝 ${canvas.x}`);
      // 고른 장소는 지도 한가운데에 온다. 왼쪽 위의 안내가 그 표시를 덮지 않는다
      const note = await page.getByText(/위치 없는 비유 \d+건/).boundingBox(), middle = canvas.y + canvas.height / 2;
      ok(`${where}: 위치 없는 비유 안내가 지도 한가운데보다 13px 넘게 위에, 지도 안에 있다`, note.y + note.height <= middle - 13 && note.x >= canvas.x && note.x + note.width <= canvas.x + canvas.width, `안내 아래 끝 ${note.y + note.height} · 지도 한가운데 ${middle}`);
    }
    const popups = await tapOverlap(page, ok, where, { phone: !landscape });
    const map = await page.locator("canvas.maplibregl-canvas").boundingBox(), list = await title.locator("xpath=../../../..").boundingBox();
    const inMap = (r) => r.top >= map.y && r.bottom <= map.y + map.height && r.left >= map.x && r.right <= map.x + map.width;
    const spots = popups.map((p) => `위 ${p.top} 아래 ${p.bottom} 왼쪽 ${p.left} 오른쪽 ${p.right}`).join(" / ");
    if (landscape) {
      ok(`${where}: 안내 창이 지도 안에 다 들어온다`, popups.length > 0 && popups.every(inMap), `지도 위 ${map.y} 아래 ${map.y + map.height} 왼쪽 ${map.x} 오른쪽 ${map.x + map.width} · 창 ${spots}`);
      // 글을 밀기 전에 설명이 두 줄 넘게 지도 안에 보인다
      const body = await page.locator(".maplibregl-popup [data-pm-body]").first().evaluate((el) => { const { top, bottom, left, right, height } = el.getBoundingClientRect(); return { top, bottom, left, right, height }; });
      ok(`${where}: 밀기 전에도 설명이 40px 넘게 지도 안에 보인다`, body.height >= 40 && inMap(body), `설명 높이 ${body.height} 위 ${body.top} 아래 ${body.bottom} · 지도 아래 끝 ${map.y + map.height}`);
    } else {
      ok(`${where}: 안내 창이 여정 목록 위쪽의 지도 안에 다 들어온다`, popups.length > 0 && popups.every((p) => p.bottom <= list.y && p.top >= map.y && p.left >= map.x && p.right <= map.x + map.width),
        `지도 위 끝 ${map.y} · 목록 위 끝 ${list.y} · 창 ${spots}`);
    }
    await snap(shot, page);
    // 글을 끝까지 민 뒤에도 이름·단추·닫기가 그 자리에 있고 다른 것에 가리지 않는다
    const shown = await page.locator(".maplibregl-popup").first().evaluate((popup) => {
      const body = popup.querySelector("[data-pm-body]"), content = popup.querySelector(".maplibregl-popup-content"), close = popup.querySelector(".maplibregl-popup-close-button"), box = content.getBoundingClientRect();
      if (!body) return { hidden: ["밀리는 글"], left: null };
      body.scrollTop = body.scrollHeight;
      const seen = (el) => { const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= box.top && r.bottom <= box.bottom && (el === at || el.contains(at)); };
      const parts = [...body.parentElement.children].filter((el) => el !== body).concat(close, body);
      const blended = getComputedStyle(close).color === getComputedStyle(content).backgroundColor ? ["닫기(바탕과 같은 색)"] : [];
      return { hidden: parts.filter((el) => !seen(el)).map((el) => el.innerText || el.className).concat(blended), left: body.scrollHeight - body.clientHeight - body.scrollTop };
    });
    ok(`${where}: 글을 끝까지 밀어도 창의 이름·장소·닫기가 가리지 않는다`, shown.hidden.length === 0 && Math.abs(shown.left) <= 1, `가린 것: ${shown.hidden.join(" / ")} · 남은 글 ${shown.left}px`);
    await snap(`${shot}-end`, page);
  }), heightChanges, heightThenPick, heightAfterDrag, ...lying.map((l) => () => playsLying(...l))].map(inTurn));
  await hiddenFirst(true);
  await hiddenFirst(false);
  await pickedThenAway(true);
  await pickedThenAway(false);

  // 지도에 나오는 장소는 모두 장소 화면이 열리고 제목이 이름이다. 인물 지도가 받는 장소를 전부 물어본다
  const get = async (path) => { const r = await fetch(`${BASE}/api${path}`); return { status: r.status, body: r.ok ? await r.json() : null }; };
  const ids = new Set();
  for (const person of (await get("/persons/curated")).body) for (const { id } of (await get(`/node/${person.id}/places`)).body.places) ids.add(id);
  const shut = [];
  for (const id of ids) {
    const { status, body } = await get(`/place/${id}`);
    if (status !== 200 || body.nameKo === id) shut.push(`${id} ${status}`);
  }
  ok("지도에 나오는 장소는 모두 장소 화면이 열리고 제목이 이름이다", ids.size > 0 && shut.length === 0, `장소 ${ids.size}곳 가운데 ${shut.length}곳: ${shut.slice(0, 5).join(" / ")}`);

  const title = () => page.locator("[data-place-view] h1").innerText();
  page = await open("#/place/recmL1lWBqWP3mAq3");
  await page.locator('[data-place-view="recmL1lWBqWP3mAq3"]').waitFor();
  ok("갈릴리의 장소 화면 제목이 갈릴리다", (await title()) === "갈릴리", await title());

  // 정리해 둔 파일에 없는 장소(시돈)는 그래프의 사건이 연도와 함께 나온다
  page = await open("#/place/recxiSg5QZWkj9Hy3");
  await page.locator('[data-place-view="recxiSg5QZWkj9Hy3"]').waitFor();
  const rows = await page.locator("[data-place-event]").allInnerTexts();
  ok("시돈의 장소 화면이 열리고 제목이 시돈이다", (await title()) === "시돈", await title());
  ok("시돈의 사건 줄마다 연도가 보인다", rows.length > 0 && rows.every((row) => /(BC|AD) \d+/.test(row)), `사건 ${rows.length}줄: ${rows.join(" / ").replaceAll("\n", " ")}`);
  await snap("13-place-graph");
});
