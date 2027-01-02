// 인물과 지도: 인물 고르기 → 소개 → 여정(지도) → 장소 → 연표 → 관계 → 의존 → 족보, 느린 연결의 여정, 바탕 그림이 늦거나 오류일 때의 여정, 응답이 오는 순서를 바꾼 전체 보기, 신약 인물의 비유·기적과 겹친 표시, 폰, 눕힌 폰과 세운 폰과 컴퓨터의 투어 재생, 소개·개요를 본 뒤 여는 여정, 장소를 골라 둔 채 떠났다가 돌아오기, 확대한 장소의 표시를 눌러 열고 닫기, 장소 응답보다 먼저 고른 정차지, 지도에 나오는 모든 장소의 장소 화면.
// 사용:  node .claude/skills/verify-biblemap/scripts/map-flow.mjs --base http://localhost:4380 --out <캡처 폴더>
import { closeLater, drive, inTurn, walkJourney } from "./lib.mjs";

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
  closeLater(page);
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

  // 바탕 그림이 늦음: 타일 응답을 잡아 둔 채로 표시를 눌러 보고, 다른 장소를 고른 뒤에 보낸다
  const tiles = /MapServer\/tile/, noted = (when) => (what, ...rest) => ok(`${when} ${what}`, ...rest);
  closeLater(page);
  page = await open("#/", { worker: false });
  let sendTiles, waiting = 0;
  const tilesHeld = new Promise((r) => { sendTiles = r; });
  await page.route(tiles, async (route) => { waiting++; await tilesHeld; await route.fallback(); });
  await page.getByRole("button", { name: /다윗/ }).first().click();
  await tab("여정");
  await walkJourney(page, noted("바탕 그림이 아직 안 왔을 때"), "다윗");
  const next = page.locator("[data-open-place]", { hasText: "시글락" }).first(), nextId = await next.getAttribute("data-open-place");
  await next.locator("xpath=../..").click({ position: { x: 5, y: 5 } });
  ok("바탕 그림이 아직 안 왔을 때 다른 장소를 골라도 지도 한가운데에 있다", waiting > 0 && (await stopAtCenter(page)).found, `붙잡은 타일 ${waiting}개`);
  await snap("7-late-tiles-held");
  const drawn = page.waitForResponse(tiles);
  sendTiles();
  await drawn;
  await page.waitForTimeout(1500); // 바탕 그림이 다 깔릴 때까지
  const late = await stopAtCenter(page);
  ok("바탕 그림이 늦게 와도 고른 장소가 그대로 가운데에 있다", late.found);
  await page.mouse.click(late.x, late.y);
  await page.locator(`[data-node-sheet="${nextId}"]`).waitFor();
  ok("바탕 그림이 늦게 온 뒤에도 표시를 누르면 그 장소가 열린다", true);
  await snap("7-late-tiles");

  // 바탕 그림이 오류: 타일이 모두 503 이다
  closeLater(page);
  page = await open("#/", { worker: false });
  await page.route(tiles, (route) => route.fulfill({ status: 503 }));
  await page.getByRole("button", { name: /다윗/ }).first().click();
  await tab("여정");
  await walkJourney(page, noted("바탕 그림이 오류일 때"), "다윗");
  await snap("7-broken-tiles");

  closeLater(page);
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

  closeLater(page);
  page = await open("#/person/paul", { phone: true });
  await page.getByText("바울의 여정", { exact: true }).waitFor();
  ok("폰에서 여정 목록이 지도 아래에 나온다", (await page.locator("canvas.maplibregl-canvas").isVisible()) && (await page.locator("[data-open-place]").count()) > 5);
  await snap("9-phone");

  // 폰을 돌리면 여정 목록은 지도 왼쪽(눕힘)과 아래(세움)를 오가고, 재생 중에는 없다. 그동안 지도는 새로 만들어지지 않는다
  closeLater(page);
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
  closeLater(page);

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
  /** 세운 폰에서 여정 목록(화면 높이의 42%)이 지도 아래쪽을 덮은 높이. 눕힌 폰과 컴퓨터는 목록이 왼쪽이라 0. 재생하는 동안에는 목록 대신 카드가 덮으므로 cardCovers 로 잰다 */
  const coveredAt = ({ width, height }) => (width > height ? 0 : height * 0.42);
  /** 재생 카드의 위 끝부터 지도의 아래 끝까지. 앱이 카드의 높이를 잘못 알아도 드러나게, 정해 둔 값이 아니라 화면에서 잰다 */
  const cardCovers = (page) => page.getByRole("button", { name: "재생 종료" }).evaluate((b) => document.querySelector("canvas.maplibregl-canvas").getBoundingClientRect().bottom - b.parentElement.parentElement.getBoundingClientRect().top);

  /** 시계를 멈출 수 있게 바꾼다. 다음에 열 때부터 듣는다. 바꾼 시계는 타이머 안에서 난 오류를 console 에만 적거나 runFor 로 던지므로, 진짜 시계처럼 화면 오류로 알리게 감싼다 */
  const fakeClock = async (page) => {
    await page.clock.install();
    await page.addInitScript(() => {
      for (const name of ["setTimeout", "setInterval", "requestAnimationFrame", "requestIdleCallback"]) {
        const set = window[name];
        window[name] = (work, ...rest) => set(typeof work !== "function" ? work : (...args) => { try { work(...args); } catch (e) { reportError(e); } }, ...rest);
      }
    });
  };
  /** 화면의 시계(그리기, 타이머, performance.now)를 모두 멈춘다. 컴퓨터가 아무리 느려도 지도와 재생이 그 자리에 있다. 시계는 지난 때로 갈 수 없어 1분 뒤로 보내 멈추므로, 움직이거나 재생하기 전에 부른다. 푸는 것은 page.clock.resume() */
  const stopClock = async (page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  /** 멈춘 시계를 조금씩 보내, 지도가 움직이는 도중에 세워 둔다 */
  const untilMoving = async (page) => {
    for (let i = 0, blank = 0, before = ""; i < 200 && blank < 400; i++) {
      const now = String((await allMarks(page, 12)).at);
      if (before && now && now !== before) return;
      before = now;
      if (now) { await page.clock.runFor(50); continue; }
      // 표시를 만드는 데는 진짜 시간이 걸린다. 그동안 움직임(600ms)이 끝나지 않게 시계는 한 장면만 보내고, 진짜로는 갈수록 길게 기다린다
      await page.clock.runFor(16);
      await page.waitForTimeout(250 + 5 * blank);
      blank += 16;
    }
    throw new Error("지도가 움직이는 도중을 보지 못했다");
  };

  /** 화면 여럿을 견줄 때, 목록의 것마다 화면 하나로 work 를 한다. 화면마다 inTurn 을 거치므로 inTurn 안에서는 부르지 않는다 */
  const each = (list, work) => Promise.all(list.map((x, i) => inTurn(() => work(x, i))));

  // 지도가 움직이는 도중에 목록 자리나 창 높이가 바뀌어도, 멈춘 뒤에 바뀐 것과 같은 곳에 멈춘다. 도중인지 시간으로 짐작하지 않게, 움직이기 전부터 바꿀 때까지 시계를 멈춰 두고 손으로 보낸다
  // busy 는 바쁜 컴퓨터를 흉내 내, 바꾸기 전에 진짜 시간을 그만큼(ms) 끈다
  const whileMoving = async (what, shot, { start, change, size = { width: 640, height: 360 }, sheet = 0, busy = 0 }) => {
    /** 처음부터 해서 바꾸기 바로 전과 다 멈춘 뒤의 표시 자리를 돌려준다 */
    const run = async (moving) => {
      const page = await openInOrder("#/tour/gospel-of-jesus", [size.width, size.height], { stoppable: true });
      await listed(page);
      await settled(page);
      await start(page, () => stopClock(page));
      await (moving ? untilMoving(page) : settled(page, (ms) => page.clock.runFor(ms)));
      if (busy) {
        await page.waitForTimeout(busy);
        ok(`${what}: 바쁜 컴퓨터에서 ${moving ? "도중에" : "멈춘 뒤에"} ${busy / 1000}초를 끌어도 재생이 첫 장소에 있다`, await page.getByText(/^1\/\d+$/).isVisible());
      }
      const before = await marks(page, coveredAt(size));
      await change(page);
      await page.clock.resume();
      await settled(page);
      const after = await marks(page, sheet);
      if (moving) await snap(shot, page);
      return { before, after };
    };
    const [still, moving] = await each([false, true], run);
    const stop = inner(still.before), want = inner(still.after);
    ok(`${what}: 지도가 움직이는 도중에 했다`, stop.length > 3 && kept(stop, moving.before) < stop.length, `멈췄을 때 ${stop.length}곳 · 하기 바로 전 ${kept(stop, moving.before)}곳`);
    ok(`${what}: 멈춘 뒤에 한 것과 표시 자리가 같다`, want.length > 3 && kept(want, moving.after) === want.length, `멈춘 뒤에 했을 때 ${want.length}곳 · 도중에 했을 때 ${kept(want, moving.after)}곳`);
  };
  const play = (page) => page.getByRole("button", { name: "투어 재생" }).click(), exit = (page) => page.getByRole("button", { name: "재생 종료" }).click();
  // 다른 투어에 갔다가 돌아오면 전체 맞춤이 움직인다
  const wholeView = async (page, stop) => {
    const go = async (tour, title) => { await page.evaluate((to) => { location.hash = to; }, `#/tour/${tour}`); await page.getByText(title, { exact: true }).first().waitFor(); };
    await go("creation-to-flood", "창조에서 홍수까지");
    await settled(page);
    await stop();
    await go("gospel-of-jesus", "예수의 생애");
  };
  const moves = [
    ["전체 맞춤 도중 폰을 세우기", "9-moving-turned", { start: wholeView, change: (page) => page.setViewportSize({ width: 360, height: 640 }), sheet: 640 * 0.42 }],
    ["세운 폰에서 전체 맞춤 도중 창 높이만 바꾸기", "9-moving-height", { start: wholeView, change: (page) => page.setViewportSize({ width: 390, height: 700 }), size: { width: 390, height: 844 }, sheet: 700 * 0.42 }],
    ["전체 맞춤 도중 투어를 재생하고 끝내기", "9-moving-play", { start: wholeView, change: async (page) => { await play(page); await exit(page); } }],
    ["재생의 첫 장소로 가는 도중 끝내기", "9-moving-exit", { start: async (page, stop) => { await stop(); await play(page); }, change: exit, busy: 14_000 }],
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

  // 세운 폰과 컴퓨터도 재생하는 동안 지금 장소가 카드 위에 남은 지도의 가운데에 있고, 끝내면 카드가 없는 지도의 가운데로 온다. 창 높이가 low 로 줄면 카드도 낮아지므로 따라와야 한다
  // early 는 첫 장소로 가는 도중에 창 높이를 줄인다. 도중인지 시간으로 짐작하지 않게 시계를 멈춰 둔다
  const playsUpright = async ([width, height], low, early = false) => {
    const where = `${width > height ? "컴퓨터" : "세운 폰"} ${width}×${height}`, shot = `9-playing-upright-${width}${early ? "-early" : ""}`;
    const page = await openInOrder("#/tour/patriarchs-covenant", [width, height], { stoppable: early });
    await listed(page);
    await settled(page);
    /** 지도가 멈추면 표시가 보이는 지도의 가운데에 있는지 보고, 그 가운데의 자리를 돌려준다. covered 를 주지 않으면 지금 카드가 덮은 높이를 잰다 */
    const centered = async (what, covered) => {
      const marks = await settled(page), sheet = covered ?? (await cardCovers(page));
      ok(`${where}: ${what} 보이는 지도의 가운데에 있다`, inMiddle(marks, sheet), `지도 ${marks.width}×${marks.height} · 아래를 덮은 높이 ${sheet}`);
      return { x: marks.width / 2, y: (marks.height - sheet) / 2 };
    };
    const shrink = () => page.setViewportSize({ width, height: low });
    if (early) await stopClock(page);
    await play(page);
    await press(page, "일시정지");
    if (early) { await untilMoving(page); await shrink(); await page.clock.resume(); }
    await centered(early ? `재생의 첫 장소로 가는 도중 창 높이가 ${low}px 로 줄어도 그 장소가` : "재생하는 동안 지금 장소가");
    await snap(shot, page);
    await press(page, "다음 정차지");
    await page.getByText(/^2\/\d+$/).waitFor();
    await centered("다음 정차지로 넘겨도 그 장소가");
    await snap(`${shot}-next`, page);
    if (!early) { await shrink(); await centered(`재생하는 동안 창 높이가 ${low}px 로 줄어도 지금 장소가`); await snap(`${shot}-low`, page); }
    await exit(page);
    await listed(page);
    const middle = await centered("재생을 끝내면 마지막 장소가", coveredAt(page.viewportSize()));
    await snap(`${shot}-end`, page);
    // 좁은 지도에는 표시가 하나만 보여 어느 장소인지 자리로는 가릴 수 없다. 눌러서 둘째 장소인지 본다
    const id = await page.locator("[data-open-place]").nth(1).getAttribute("data-open-place");
    await page.locator("canvas.maplibregl-canvas").click({ position: middle });
    await page.locator('[data-node-sheet-open="true"]').waitFor();
    ok(`${where}: 가운데의 표시를 누르면 다음으로 넘긴 그 장소가 열린다`, (await page.locator(`[data-node-sheet="${id}"]`).count()) === 1, `둘째 장소 ${id}`);
  };
  const upright = [[[360, 640], 560], [[390, 844], 700], [[1280, 820], 600], [[390, 844], 700, true], [[1280, 820], 600, true]];

  // 재생하다 멈추고 비유·기적 표시를 눌러 연 안내 창도 카드 위에 남은 지도 안에 열린다
  const popupWhilePlaying = async ([width, height]) => {
    const where = `폰 ${width}×${height} 재생 중`;
    const page = await openInOrder("#/tour/gospel-of-jesus", [width, height]);
    await listed(page);
    await page.getByRole("button", { name: "비유·기적" }).click();
    await page.getByText(/위치 없는 비유 \d+건/).waitFor();
    await settled(page);
    await play(page);
    await press(page, "일시정지");
    // 15번째 정차지 가버나움에는 비유·기적 표시가 장소 표시와 겹쳐 있다
    for (let i = 2; i <= 15; i++) {
      await press(page, "다음 정차지");
      await page.getByText(new RegExp(`^${i}/\\d+$`)).waitFor();
    }
    const marks = await settled(page), x = marks.width / 2;
    let y = (marks.height - (await cardCovers(page))) / 2;
    const upright = height > width;
    if (upright) {
      // 세운 폰은 지도 가운데를 「위치 없는 비유」 안내가 덮는다. 지도를 조금 밀어 표시를 그 아래로 내린다
      const box = await page.locator("canvas.maplibregl-canvas").boundingBox(), from = box.y + y + 60;
      await page.mouse.move(box.x + x, from);
      await page.mouse.down();
      await page.mouse.move(box.x + x, from + 60, { steps: 12 });
      await page.waitForTimeout(500); // 멈췄다가 떼야 지도가 더 미끄러지지 않는다
      await page.mouse.up();
      await settled(page);
      y += 60;
    }
    await page.locator("canvas.maplibregl-canvas").click({ position: { x, y } });
    const popup = page.locator(".maplibregl-popup", { hasText: /✨ 기적|📜 비유/ });
    await popup.waitFor();
    await settled(page); // 안내 창을 들이려 지도가 옮겨진다
    const top = await page.locator("canvas.maplibregl-canvas").evaluate((c) => c.getBoundingClientRect().top);
    const card = await page.getByRole("button", { name: "재생 종료" }).evaluate((b) => b.parentElement.parentElement.getBoundingClientRect().top);
    const hidden = await popup.evaluate((el, [top, card]) => {
      const parts = { 이름: el.querySelector(".maplibregl-popup-content > div > div:nth-child(2)"), 닫기: el.querySelector(".maplibregl-popup-close-button") };
      return Object.entries(parts).flatMap(([what, part]) => {
        const r = part.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.top >= top && r.bottom <= card && r.left >= 0 && r.right <= innerWidth && (at === part || part.contains(at)) ? [] : [`${what}(위 ${r.top} 아래 ${r.bottom})`];
      });
    }, [top, card]);
    ok(`${where}: 비유·기적 안내 창의 이름과 닫기가 카드 위 지도 안에 있고 가리지 않는다`, hidden.length === 0, `${hidden.join(" · ")} · 지도 위 끝 ${top} · 카드 위 끝 ${card}`);
    // 창이 들어갈 만큼 지도가 남는 세운 폰은 창 전체가, 모자라는 눕힌 폰은 설명을 가장 작게(40px) 줄인 창이 놓인다
    const { bottom, body } = await popup.evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, body: el.querySelector("[data-pm-body]").offsetHeight }));
    ok(`${where}: 안내 창이 ${upright ? "통째로 카드 위에 있다" : "설명을 줄여 자리에 맞춘다"}`, upright ? bottom <= card : body <= 40, `창 아래 끝 ${bottom} · 카드 위 끝 ${card} · 설명 높이 ${body}`);
    await snap(`10-playing-popup-${width}`, page);
  };

  // 주소로 바로 연 전체 보기는 장소와 여정 가운데 무엇이 먼저 와도 같은 자리에 멈춘다. 여정이 오면 목록이 왼쪽에 나타나 지도가 좁아진다
  const journey = /\/person\/[^/?]+\/journey(\?|$)/, tourData = /\/tour\/[^/?]+(\?|$)/;
  /** 지도 전체에서 표시가 있는 자리들(4px 간격)과 그 끝에서 지도 끝까지의 거리. 12px 간격으로 먼저 찾고 그 둘레만 촘촘히 본다. step 이 12 면 둘레는 보지 않는다 */
  const allMarks = (page, step = 4) => page.locator("canvas.maplibregl-canvas").evaluate((c, step) => {
    const box = c.getBoundingClientRect(), hits = [], seen = new Set();
    const move = (x, y) => c.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: box.x + x, clientY: box.y + y }));
    const hand = () => c.style.cursor === "pointer";
    const mark = (x, y) => {
      const was = hand();
      move(x, y);
      // 겹친 표시에서 한쪽만 벗어나도 손가락 모양이 풀린다. 풀린 곳은 밖에서 다시 들어와 본다
      if (was && !hand()) { move(1, 1); move(x, y); }
      return hand();
    };
    for (let x = 4; x < box.width; x += 12) for (let y = 4; y < box.height; y += 12) {
      if (!mark(x, y)) continue;
      if (step === 12) { hits.push([x, y]); continue; }
      for (let nx = x - 12; nx <= x + 12; nx += 4) for (let ny = y - 12; ny <= y + 12; ny += 4) {
        if (nx < 0 || ny < 0 || nx >= box.width || ny >= box.height || seen.has(`${nx},${ny}`)) continue;
        seen.add(`${nx},${ny}`);
        if (mark(nx, ny)) hits.push([nx, ny]);
      }
    }
    const xs = hits.map(([x]) => x), ys = hits.map(([, y]) => y);
    return { at: hits.map(String), width: box.width, height: box.height, left: Math.min(...xs), right: box.width - Math.max(...xs), top: Math.min(...ys), bottom: box.height - Math.max(...ys) };
  }, step);
  /** 표시의 가장자리는 1px 에도 갈리므로 사방이 다 표시인 안쪽만 견준다 */
  const innerMarks = ({ at }) => at.filter((h) => { const [x, y] = h.split(",").map(Number); return [[x - 4, y], [x + 4, y], [x, y - 4], [x, y + 4]].every((n) => at.includes(String(n))); });
  const sameMarks = (what, want, got) => {
    const inner = innerMarks(want), kept = inner.filter((h) => got.at.includes(h)).length;
    ok(`${what} 표시 자리가 같다`, inner.length > 3 && kept === inner.length && want.width === got.width, `${inner.length}곳 가운데 ${kept}곳 · 지도 폭 ${want.width} → ${got.width}`);
  };
  /** 전체 맞춤은 표시들을 지도 한가운데에 둔다. 밖으로 나간 표시가 있으면 남은 표시가 한쪽으로 쏠리거나 지도 끝에 닿는다 */
  const allInside = (what, { left, right, top, bottom }) => ok(`${what} 표시가 모두 지도 안에 있다`, Math.min(left, right, top, bottom) >= 30 && Math.abs(left - right) <= 12 && Math.abs(top - bottom) <= 12, `지도 끝까지 왼쪽 ${left} 오른쪽 ${right} 위 ${top} 아래 ${bottom}`);
  const listed = (page) => page.locator("[data-open-place]").first().waitFor();
  /** what 의 응답을 붙잡는다. 보내고 다 올 때까지 기다리는 함수를 돌려준다 */
  const hold = async (page, what) => {
    let send;
    const held = new Promise((r) => { send = r; });
    await page.route(what, async (route) => { await held; await route.continue(); });
    return async () => { const came = page.waitForResponse(what); send(); await came; };
  };
  /** go 로 화면을 열고, first 의 응답이 온 뒤 later 의 응답을 보낸다. later 가 없으면 막지 않는다. ready 는 응답이 화면에 나타날 때까지 기다리는 함수다. 바쁘면 응답이 오고도 한참 뒤에 나타난다. moving 이면 시계를 멈춰, later 가 지도가 움직이는 도중에 오게 한다 */
  const inOrder = async (page, go, { first, later, moving = false, ready = async () => {} }) => {
    const send = later && (await hold(page, later)), arrived = first && page.waitForResponse(first);
    if (moving) await stopClock(page);
    await go();
    if (moving) {
      // 장소 요청은 지도가 그려져야 나가므로 응답이 올 때까지 시계를 보낸다
      let came = false;
      const seen = arrived.then(() => { came = true; });
      while (!came) { await page.clock.runFor(50); await Promise.race([seen, page.waitForTimeout(50)]); }
      await untilMoving(page);
    }
    await arrived;
    await ready(page);
    if (later) await send();
    if (moving) { await listed(page); await page.clock.resume(); }
  };
  /** stoppable 이면 시계를 멈출 수 있게 연다. 지도는 뜰 때의 시계를 계속 쓰므로 열기 전에 바꿔야 한다 */
  const openInOrder = async (hash, [width, height], { broke = null, stoppable = false, ...order } = {}) => {
    // 앱이 돌지 않는 파일에서 시작한다. 앱 화면에서 시작하면 그 화면의 응답이나 주소 바꾸기가 끼어든다
    const page = await open("favicon.svg", { phone: height < 500 || width < 500, worker: false, broke });
    await page.setViewportSize({ width, height });
    if (broke) await page.route(broke, (route) => route.fulfill({ status: 500 }));
    if (stoppable || order.moving) await fakeClock(page);
    await inOrder(page, () => page.goto(`${BASE}/${hash}`), order);
    return page;
  };
  /** 전체 맞춤(600ms)보다 길게 쉬고, 그리기가 밀려 그대로인 것을 멈춤으로 보지 않게 두 번 그려질 때까지 기다린다. 시계를 멈춘 화면은 저절로 그려지지 않으므로 시계를 보내는 함수를 run 으로 준다 */
  const rest = async (page, run = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))) => { await page.waitForTimeout(700); await run(700); };
  /** 지도가 멈춘 뒤의 표시 자리. 지도가 뜨는 때는 컴퓨터가 바쁜 만큼 늦어지므로 시간으로 짐작하지 않고, 두 번 이어 재서 같아야 멈춘 것으로 본다 */
  const settled = async (page, run) => {
    for (let i = 0, before = ""; i < 40; i++) {
      await rest(page, run);
      const marks = await allMarks(page), now = JSON.stringify(marks);
      if (marks.at.length && now === before) return marks;
      before = now;
    }
    throw new Error("지도가 멈추지 않았거나 지도 안에 표시가 하나도 없다");
  };
  /** 여정이 먼저 · 장소가 먼저 와 지도가 움직이는 도중에 여정 · 장소가 먼저 와 지도가 멈춘 뒤에 여정. 투어는 stops 를 tourData 로 준다 */
  const orders = (stops = journey) => [{ first: stops, later: places, ready: listed }, { first: places, later: stops, moving: true }, { first: places, later: stops, ready: settled }];
  // 다니엘의 장소는 가로로 길어, 목록이 나타나기 전의 폭에 맞추면 양 끝이 지도 밖으로 나간다. 다윗은 멀리 떨어진 한 곳을 맞춤에서 빼므로 자리만 견준다
  const personOrders = async (size) => {
    for (const [who, name, wide] of [["david", "다윗"], ["daniel", "다니엘", true]]) {
      const where = `${size.join("×")} ${name}:`, hash = `#/person/${who}`;
      const [after, during, still] = await each(orders(), async (order) => {
        const page = await openInOrder(hash, size, order);
        await listed(page);
        const marks = await settled(page);
        if (order.ready === settled) await snap(`11-order-${who}-${size[0]}`, page);
        return marks;
      });
      if (wide) allInside(`${where} 여정이 먼저 오면`, after);
      sameMarks(`${where} 장소가 먼저 와 지도가 움직이는 도중에 여정이 와도`, after, during);
      sameMarks(`${where} 장소가 먼저 와 지도가 멈춘 뒤에 여정이 와도`, after, still);
    }
  };
  // 장소를 고른 채 허브나 투어 목록에 갔다가 뒤로 오면, 인물이든 투어든 고른 장소를 맞춘 자리에 멈춘다. 지도의 맨 아래에 홀로 있는 표시를 누른다(바울은 오른쪽 절반의 알렉산드리아, 투어는 이집트). 눕힌 폰의 좁은 지도에서는 다른 표시와 겹치므로 넓은 화면에서 누르고 나간 곳에서 줄인다. 둘레에 펼쳐지는 사건은 크기가 때에 따라 달라, 사건을 빈 것으로 주고 장소의 자리만 견준다
  const backs = [
    { shot: "11-back", name: "바울의 알렉산드리아를 고르고 허브에", hash: "#/person/paul", id: "recBH7NuHKP1aJEqF", stops: journey, rightHalf: true, leave: { name: "인물", exact: true }, left: (page) => page.getByRole("heading", { name: "성경 인물 탐험" }) },
    { shot: "11-back-tour", name: "투어의 이집트를 고르고 투어 목록에", hash: "#/tour/gospel-of-jesus", id: "recfrXyxhuYOczKTm", stops: tourData, leave: { name: /테마 목록/ }, left: (page) => page.getByText("여러 인물의 여정을 하나의 주제로 엮어 따라갑니다") },
  ];
  /** 지도가 멈추면 맨 아래에 홀로 있는 표시를 누른다 */
  const tapLowest = async (page, rightHalf) => {
    const whole = await settled(page);
    const lowest = innerMarks(whole).map((h) => h.split(",").map(Number)).filter(([x]) => !rightHalf || x > whole.width / 2).reduce((a, b) => (b[1] > a[1] ? b : a));
    await page.locator("canvas.maplibregl-canvas").click({ position: { x: lowest[0], y: lowest[1] } });
  };
  /** 표시가 보이는 지도(아래쪽을 덮은 높이 covered 를 뺀 곳)의 한가운데에 있는가 */
  const inMiddle = (marks, covered = 0) => innerMarks(marks).some((h) => { const [x, y] = h.split(",").map(Number); return Math.abs(x - marks.width / 2) <= 6 && Math.abs(y - (marks.height - covered) / 2) <= 6; });
  const backToPlace = async (size, { shot, name, hash, id, stops, rightHalf, leave, left }) => {
    const where = `${size.join("×")} ${name} 갔다가 뒤로 오면:`, came = stops === tourData ? "투어가" : "여정이";
    const [after, during, still] = await each(orders(stops), async (order) => {
      const page = await openInOrder(hash, [1280, 820], { stoppable: order.moving }), sheet = page.locator(`[data-node-sheet="${id}"]`);
      await page.route(/\/neighbors\/grouped/, (route) => route.fulfill({ json: {} }));
      await listed(page);
      await tapLowest(page, rightHalf);
      await sheet.waitFor();
      await page.getByRole("button", leave).click();
      await left(page).waitFor();
      await page.setViewportSize({ width: size[0], height: size[1] });
      await inOrder(page, () => page.goBack(), order);
      await listed(page);
      await sheet.waitFor();
      const marks = await settled(page);
      if (order.ready === settled) await snap(`${shot}-${size[0]}`, page);
      return marks;
    });
    // 폰은 상세 시트가 덮는 만큼 위로 올려 맞추므로 한가운데인지는 컴퓨터에서만 본다. 투어의 장소 응답은 고른 장소 하나뿐이라 그 표시가 한가운데에 온다
    if (size[0] > 768) {
      if (stops === tourData) ok(`${where} 투어가 먼저 오면 고른 장소가 지도 한가운데에 있다`, inMiddle(after), `지도 ${after.width}×${after.height}`);
      else allInside(`${where} 여정이 먼저 오면`, after);
    }
    sameMarks(`${where} 장소가 먼저 와 지도가 움직이는 도중에 ${came} 와도`, after, during);
    sameMarks(`${where} 장소가 먼저 와 지도가 멈춘 뒤에 ${came} 와도`, after, still);
  };
  const zoomIn = async (page) => { await page.locator("canvas.maplibregl-canvas").press("Equal"); return settled(page); };
  // 목록이 지도 옆에 새로 나타나지 않으면 여정이 늦게 와도 사용자가 확대한 지도를 건드리지 않는다. turn 은 여정을 기다리며 확대한 뒤에 돌릴 크기다
  const keepsZoom = async (size, turn) => {
    const page = await open("favicon.svg", { phone: true, worker: false });
    await page.setViewportSize({ width: size[0], height: size[1] });
    const send = await hold(page, journey), arrived = page.waitForResponse(places);
    await page.goto(`${BASE}/#/person/david`);
    await arrived;
    await settled(page);
    let zoomed = await zoomIn(page);
    if (turn) { await page.setViewportSize({ width: turn[0], height: turn[1] }); zoomed = await settled(page); }
    await send();
    await listed(page);
    sameMarks(`${size.join("×")} 다윗: 여정을 기다리며 확대하${turn ? `고 ${turn.join("×")} 로 돌리` : ""}면 여정이 와도`, zoomed, await settled(page));
  };
  // 앞 인물의 목록이 떠 있는 채로 인물을 바꾼다. 앞 인물의 번호가 여정이 올 때까지 남으므로, 여정이 먼저 온 것과 견준다
  const keepsZoomOnSwitch = async (size, turn) => {
    const [first, last] = await each([true, false], async (journeyFirst) => {
      const page = await openInOrder("#/person/daniel", size);
      await listed(page);
      await settled(page);
      const send = await hold(page, journey), arrived = page.waitForResponse(places);
      await page.evaluate(() => { location.hash = "#/person/david"; });
      await arrived;
      if (journeyFirst) await send();
      await settled(page);
      await zoomIn(page);
      if (turn) { await page.setViewportSize({ width: turn[0], height: turn[1] }); await settled(page); }
      if (!journeyFirst) await send();
      await page.getByText("다윗의 여정", { exact: true }).waitFor();
      return settled(page);
    });
    sameMarks(`${size.join("×")} 다니엘에서 다윗으로: 여정을 기다리며 확대하${turn ? `고 ${turn.join("×")} 로 돌리` : ""}면 여정이 와도`, first, last);
  };
  // 셋의 여정은 좌표가 없어 지도가 숨는다. 다음 인물의 장소가 그때 먼저 오고, 여정이 와서 지도가 다시 나타나도 바로 연 것과 같다
  const fromHiddenMap = async (size) => {
    const [plain, shown] = await each(["daniel", "seth"], async (who) => {
      const page = await openInOrder(`#/person/${who}`, size);
      if (who === "seth") {
        await page.locator("canvas.maplibregl-canvas").waitFor({ state: "hidden" });
        await page.getByText("셋의 여정", { exact: true }).waitFor();
        await inOrder(page, () => page.evaluate(() => { location.hash = "#/person/daniel"; }), { first: places, later: journey, ready: rest });
      }
      await listed(page);
      return settled(page);
    });
    sameMarks(`${size.join("×")} 셋에서 다니엘로: 숨은 지도에 장소가 먼저 와도`, plain, shown);
  };
  // 다른 탭에 가 있는 동안 지도는 숨어 크기를 모른다. 그동안 온 응답에 맞춘 것이 돌아온 뒤에 작게 남지 않고, 폭만 바뀐 것은 다시 맞출 까닭이 아니다
  const leave = async (page) => { await page.getByRole("button", { name: "연표", exact: true }).click(); await page.locator("canvas.maplibregl-canvas").waitFor({ state: "hidden" }); };
  const comeBack = async (page) => { await page.getByRole("button", { name: "여정", exact: true }).click(); await page.locator("canvas.maplibregl-canvas").waitFor(); };
  const whileAway = async (size) => {
    const [plain, late, intro] = await each([["", {}], ["", { first: places, later: journey, ready: async (page) => { await settled(page); await leave(page); } }], ["/intro", { first: places }]], async ([view, order], i) => {
      const page = await openInOrder(`#/person/daniel${view}`, size, order);
      await page.getByText("다니엘의 여정", { exact: true }).waitFor({ state: "attached" });
      if (i > 0) await comeBack(page);
      const marks = await settled(page);
      if (i === 1) await snap(`11-away-${size[0]}`, page);
      return marks;
    });
    sameMarks(`${size.join("×")} 다니엘: 여정을 기다리며 연표에 가 있는 동안 여정이 와도, 돌아오면`, plain, late);
    sameMarks(`${size.join("×")} 다니엘: 소개를 보는 동안 장소가 와도, 여정을 열면`, plain, intro);
  };
  const turnsWhileAway = async (size, turn) => {
    const [stayed, back] = await each([false, true], async (away) => {
      const page = await openInOrder("#/person/david", size);
      await listed(page);
      await settled(page);
      for (let i = 0; i < 2; i++) await zoomIn(page); // 한 번만 키우면 세운 폰의 전체 보기와 배율이 거의 같다
      if (away) await leave(page);
      await page.setViewportSize({ width: turn[0], height: turn[1] });
      if (away) await comeBack(page);
      return settled(page);
    });
    sameMarks(`${size.join("×")} 다윗: 확대하고 연표에 가 있는 동안 ${turn.join("×")} 로 바뀌어도, 돌아오면`, stayed, back);
  };
  const pickedWhileAway = async (size) => {
    const [stayed, back] = await each([false, true], async (away) => {
      const page = await openInOrder("favicon.svg", size), send = await hold(page, places);
      await page.goto(`${BASE}/#/person/daniel`);
      await listed(page);
      await page.locator("[data-open-place]").first().locator("xpath=../..").click({ position: { x: 5, y: 5 } });
      if (away) await leave(page);
      await send();
      if (away) { await rest(page); await comeBack(page); }
      return settled(page);
    });
    sameMarks(`${size.join("×")} 다니엘: 장소를 고르고 연표에 가 있는 동안 장소 응답이 와도, 돌아오면`, stayed, back);
  };
  const closeSheet = async (page) => { await page.locator('[data-node-sheet-open="true"]').getByRole("button", { name: "닫기" }).first().click(); await page.locator('[data-node-sheet-open="false"]').waitFor({ state: "attached" }); };
  /** 검색에서 word 로 찾은 것(id)의 창을 연다 */
  const search = async (page, word, id) => { await page.keyboard.press("/"); await page.getByLabel("검색어").fill(word); await page.locator(`[data-search-node="${id}"]`).click(); await page.locator(`[data-node-sheet="${id}"]`).waitFor(); };
  /** what 의 다음 요청 하나를 끊는다. act 를 하고, 끊긴 것을 본 뒤에 돌아온다. 응답이 없어 실패한 요청으로 세지 않는다 */
  const cut = async (page, what, act) => { await page.route(what, (route) => route.abort(), { times: 1 }); await Promise.all([page.waitForEvent("requestfailed", (r) => what.test(r.url())), act()]); };
  /** act 를 하고 장소 응답이 온 뒤, 멈춘 지도의 표시 자리 */
  const arrives = async (page, act) => { await Promise.all([page.waitForResponse(places), act()]); return settled(page); };
  const lookAtEvent = async (page) => {
    await leave(page);
    await page.getByText("베들레헴에서 다윗 기름부음", { exact: true }).filter({ visible: true }).first().click();
    await closeSheet(page);
  };
  // 연표의 사건을 눌렀다 닫으면 같은 인물의 장소를 다시 받는다. 이미 맞춰 둔 지도이므로 보던 그대로 둔다. late 면 그 응답이 돌아온 뒤에 온다
  const looksAtEvent = async (size, late = false) => {
    const [stayed, back] = await each([false, true], async (away) => {
      const page = await openInOrder("#/person/david", size);
      await listed(page);
      await settled(page);
      await page.locator("[data-open-place]").nth(3).locator("xpath=../..").click({ position: { x: 5, y: 5 } });
      await settled(page);
      for (let i = 0; i < 2; i++) await zoomIn(page);
      if (away) {
        const send = late && (await hold(page, places));
        await lookAtEvent(page);
        if (!late) await rest(page);
        await comeBack(page);
        if (late) { await rest(page); await send(); }
      }
      const marks = await settled(page);
      if (away) await snap(`11-event-${size[0]}${late ? "-late" : ""}`, page);
      return marks;
    });
    sameMarks(`${size.join("×")} 다윗: 장소를 골라 확대하고 연표의 사건을 눌러 본 뒤 돌아오면${late ? " 장소 응답이 그 뒤에 와도" : ""}`, stayed, back);
  };
  // 소개부터 보면 지도를 아직 맞춘 적이 없다. 그사이 사건을 눌러 보았어도 처음 열 때는 맞춘다
  const eventBeforeMap = async (size) => {
    const [plain, first] = await each(["", "/intro"], async (view) => {
      const page = await openInOrder(`#/person/david${view}`, size, { first: places });
      await page.getByText("다윗의 여정", { exact: true }).waitFor({ state: "attached" });
      if (view) { await lookAtEvent(page); await rest(page); await comeBack(page); }
      return settled(page);
    });
    sameMarks(`${size.join("×")} 다윗: 소개와 연표의 사건을 먼저 보고 여정을 열어도`, plain, first);
  };
  const around = /\/neighbors\/grouped(\?|$)/;
  /** 다윗의 시글락을 목록에서 골라 확대해 둔다. 누르기 전의 표시 자리 before 와, 가운데의 표시를 눌러 창을 여는 tap 을 돌려준다 */
  const zoomedPlace = async (size) => {
    const page = await openInOrder("#/person/david", size);
    await listed(page);
    await settled(page);
    const name = page.locator("[data-open-place]", { hasText: "시글락" }).first(), id = await name.getAttribute("data-open-place");
    await name.locator("xpath=../..").click({ position: { x: 5, y: 5 } });
    await settled(page);
    await zoomIn(page);
    const before = await zoomIn(page), box = await page.locator("canvas.maplibregl-canvas").boundingBox(), sheet = page.locator(`[data-node-sheet="${id}"]`);
    const tap = async () => { await page.mouse.click(box.x + box.width / 2, box.y + (box.height - coveredAt(page.viewportSize())) / 2); await sheet.waitFor(); };
    return { page, id, before, tap };
  };
  /** 펼쳐진 뒤(opened)에 새로 생긴 표시, 곧 둘레의 사건 하나를 눌러 그 창을 연다. folded 는 펼쳐지기 전의 표시 자리다 */
  const tapEvent = async (page, folded, opened) => {
    const [x, y] = innerMarks(opened).filter((h) => !folded.at.includes(h))[0].split(",").map(Number), place = await page.locator("[data-node-sheet]").getAttribute("data-node-sheet");
    await page.locator("canvas.maplibregl-canvas").click({ position: { x, y } });
    await page.locator(`[data-node-sheet]:not([data-node-sheet="${place}"])`).waitFor();
  };
  // 표시를 눌러 연 장소는 둘레에 펼칠 사건이 늦거나 없거나 오지 못해도, 지도가 누르기 전 그대로 있다. 펼친 사건도 표시라서 펼쳐지면 표시 자리가 늘어난다
  const opensWhereTapped = async (size) => {
    const where = `${size.join("×")} 다윗: 확대한 장소의 표시를 눌렀을 때 둘레의 사건이`;
    await each([["아직 안 와도", "late"], ["없어도", "none"], ["오지 못해도", "fails"]], async ([what, how]) => {
      const { page, before, tap } = await zoomedPlace(size);
      const send = how === "late" && (await hold(page, around));
      if (how === "none") await page.route(around, (route) => route.fulfill({ json: {} }));
      if (how === "fails") await page.route(around, (route) => route.abort(), { times: 1 }); // 끊긴 것이라 응답이 없어 실패한 요청으로 세지 않는다
      const arrived = page.waitForResponse(places);
      await tap();
      await arrived;
      const opened = await settled(page);
      sameMarks(`${where} ${what}, 누르기 전과`, before, opened);
      ok(`${where} ${what} 다른 표시가 지도에 들어오지 않는다`, opened.at.length === before.at.length, `표시 ${before.at.length}곳 → ${opened.at.length}곳`);
      await snap(`14-tap-${how}-${size[0]}`, page);
      // 세운 폰은 상세 시트가 가운데의 표시까지 덮어 다시 누를 수 없다
      if (how === "none" || (how === "fails" && size[0] <= 768)) return;
      await (how === "late" ? send() : tap());
      const spread = await settled(page), then = how === "late" ? "늦게 와도" : "오지 못해 다시 눌러도";
      sameMarks(`${where} ${then}, 누르기 전과`, before, spread);
      ok(`${where} ${then} 둘레에 펼쳐진다`, spread.at.length > opened.at.length, `표시 ${opened.at.length}곳 → ${spread.at.length}곳`);
      await snap(`14-tap-${how}-${size[0]}-spread`, page);
    });
  };
  // 표시를 눌러 연 적이 있는 장소도 검색이나 상세 시트에서 고르면 그 장소의 맞춤을 한다. 표시를 누른 적이 없을 때와 견준다
  const picksTapped = async (size) => {
    const [plain, again, inSheet, afterCut, spread, folded] = await each(["검색", "닫고 검색", "상세 시트", "끊긴 뒤 검색", "펼친 채 닫고 검색", "접고 닫고 검색"], async (how) => {
      const { page, id, before, tap } = await zoomedPlace(size);
      if (how === "펼친 채 닫고 검색" || how === "접고 닫고 검색") {
        const opened = await arrives(page, tap);
        if (how === "접고 닫고 검색") { await arrives(page, () => tapEvent(page, before, opened)); await arrives(page, tap); }
        await arrives(page, () => closeSheet(page));
        await zoomIn(page);
      }
      await page.route(around, (route) => route.fulfill({ json: {} }));
      if (how === "닫고 검색" || how === "상세 시트") await tap();
      if (how === "닫고 검색") await closeSheet(page);
      if (how === "끊긴 뒤 검색") {
        await search(page, "시글락", id);
        await settled(page);
        await cut(page, places, () => closeSheet(page));
        for (let i = 0; i < 2; i++) await zoomIn(page);
      }
      const press = (name) => page.locator("[data-node-sheet]").getByRole("button", { name }).first().click();
      if (how === "상세 시트") for (const name of [/^사건\s*\d/, "다윗이 시글락을 거점으로 삼음", /^장소\s*\d/, /^시글락/]) await press(name);
      else await search(page, "시글락", id);
      await page.locator(`[data-node-sheet="${id}"]`).waitFor();
      return { before, after: await settled(page) };
    });
    // 이미 고른 정차지라 가운데는 그대로이고 배율이 전체 맞춤으로 바뀌어, 확대해서 밀려났던 표시가 들어온다
    ok(`${size.join("×")} 다윗: 검색에서 장소를 고르면 지도가 그 장소에 맞춘다`, inMiddle(plain.after) && plain.after.at.length > plain.before.at.length, `표시 ${plain.before.at.length}곳 → ${plain.after.at.length}곳`);
    sameMarks(`${size.join("×")} 다윗: 표시를 눌러 연 창을 닫고 검색에서 그 장소를 골라도`, plain.after, again.after);
    sameMarks(`${size.join("×")} 다윗: 표시를 눌러 연 장소를 상세 시트에서 다시 골라도`, plain.after, inSheet.after);
    sameMarks(`${size.join("×")} 다윗: 검색에서 고른 장소의 창을 닫을 때 장소 응답이 끊겼어도, 확대한 뒤 검색에서 그 장소를 다시 고르면`, plain.after, afterCut.after);
    sameMarks(`${size.join("×")} 다윗: 둘레에 사건이 펼쳐진 채 창을 닫고 확대한 뒤 검색에서 그 장소를 골라도`, plain.after, spread.after);
    sameMarks(`${size.join("×")} 다윗: 둘레의 사건을 연 채 그 표시를 다시 눌러 접고, 창을 닫고 확대한 뒤 검색에서 그 장소를 골라도`, plain.after, folded.after);
  };
  /** 지도가 그대로인지 본다. 전체 보기로 돌아가면 표시가 많아져 앞의 자리를 모두 덮기도 하므로, 표시가 늘지 않았는지도 본다 */
  const stays = (what, want, got) => { sameMarks(what, want, got); ok(`${what} 다른 표시가 지도에 들어오지 않는다`, got.at.length === want.at.length, `표시 ${want.at.length}곳 → ${got.at.length}곳`); };
  // 창을 닫으면 같은 인물의 장소를 다시 받는다. 보던 지도이므로 누르기 전 그대로 둔다. 둘레에 펼쳐지는 사건이 재는 것을 흐리지 않게 빈 것으로 준다
  const closesWhereTapped = async (size) => {
    const where = `${size.join("×")} 다윗: 확대한 장소의 표시를 눌러 연 창을`;
    await each([["닫으면", "plain"], ["닫고 장소 응답이 늦게 와도", "late"], ["닫을 때 장소 응답이 끊긴 뒤 다시 열고 닫아도", "fails"]], async ([what, how]) => {
      const { page, before, tap } = await zoomedPlace(size);
      await page.route(around, (route) => route.fulfill({ json: {} }));
      await arrives(page, tap);
      if (how === "fails") { await cut(page, places, () => closeSheet(page)); await settled(page); await arrives(page, tap); } // 좁은 화면은 내려가는 상세 시트가 잠깐 표시를 덮는다
      if (how === "late") {
        const send = await hold(page, places);
        await closeSheet(page);
        await rest(page);
        await send();
      }
      stays(`${where} ${what}, 누르기 전과`, before, await (how === "late" ? settled(page) : arrives(page, () => closeSheet(page))));
      await snap(`15-close-${how}-${size[0]}`, page);
    });
  };
  // 둘레에 펼쳐진 사건은 창을 닫아도 남는다. 그 표시를 다시 눌러 열어도, 사건이 창을 닫은 뒤에 늦게 펼쳐졌어도, 펼쳐진 사건을 눌러 보고 닫아도 지도는 처음 눌렀을 때 그대로다
  const reopensWhereTapped = async (size) => {
    const where = `${size.join("×")} 다윗: 확대한 장소의 표시를 눌러 둘레에 사건이 펼쳐진 뒤`;
    const opened = await inTurn(async () => {
      const { page, before, tap } = await zoomedPlace(size), opened = await arrives(page, tap);
      ok(`${where} 표시가 늘어난다`, opened.at.length > before.at.length, `표시 ${before.at.length}곳 → ${opened.at.length}곳`);
      stays(`${where} 창을 닫아도, 처음 눌렀을 때와`, opened, await arrives(page, () => closeSheet(page)));
      stays(`${where} 창을 닫고 그 표시를 다시 눌러도, 처음 눌렀을 때와`, opened, await arrives(page, tap));
      await snap(`15-reopen-${size[0]}`, page);
      // 세운 폰은 상세 시트가 둘레의 사건까지 덮어 누를 수 없다
      if (size[0] <= 768) return opened;
      const looked = await arrives(page, () => tapEvent(page, before, opened));
      stays(`${where} 그 사건을 눌러도, 처음 눌렀을 때와`, opened, looked);
      stays(`${where} 그 사건을 눌러 보고 닫아도, 처음 눌렀을 때와`, opened, await arrives(page, () => page.locator('[data-node-sheet-open="true"]').getByRole("button", { name: "닫기" }).first().click()));
      return opened;
    });
    await inTurn(async () => {
      const { page, tap } = await zoomedPlace(size), send = await hold(page, around);
      await arrives(page, tap);
      await arrives(page, () => closeSheet(page));
      await send();
      await settled(page);
      stays(`${where} 그 사건이 창을 닫은 뒤에 왔어도 그 표시를 다시 누르면, 처음 눌렀을 때와`, opened, await arrives(page, tap));
    });
  };
  // 펼친 표시를 다시 누르면 둘레의 사건이 접힌다. 접혀도 표시를 눌러 고른 것이므로 지도는 누르기 전 그대로다. 사건의 창을 연 채 누르든, 장소 응답을 기다리는 동안 빈 곳이나 같은 표시를 누르든 같다. 세운 폰은 상세 시트가 둘레의 사건까지 덮어 누를 수 없다
  const foldsWhereTapped = async () => {
    const where = "1280×820 다윗: 확대한 장소의 표시를 눌러 둘레에 사건이 펼쳐진 뒤";
    await each(["사건을", "빈 곳을", "같은 표시를"], async (next) => {
      const { page, before, tap } = await zoomedPlace([1280, 820]);
      if (next === "사건을") {
        const opened = await arrives(page, tap);
        await arrives(page, () => tapEvent(page, before, opened));
        stays(`${where} 그 사건을 연 채 그 표시를 다시 눌러도, 누르기 전과`, before, await arrives(page, tap));
        await snap("15-fold", page);
        stays(`${where} 그 사건을 연 채 그 표시를 다시 누르고 창을 닫아도, 누르기 전과`, before, await arrives(page, () => closeSheet(page)));
        return;
      }
      const send = await hold(page, places);
      await tap();
      const opened = await settled(page);
      ok(`${where} ${next} 누르기 전에 표시가 늘어나 있다`, opened.at.length > before.at.length, `표시 ${before.at.length}곳 → ${opened.at.length}곳`);
      if (next === "같은 표시를") await tap();
      else {
        const far = (x, y) => opened.at.every((h) => { const [mx, my] = h.split(",").map(Number); return Math.hypot(mx - x, my - y) > 40; });
        const x = 60, y = Array.from({ length: 50 }, (_, i) => 120 + i * 10).find((y) => far(x, y));
        await page.locator("canvas.maplibregl-canvas").click({ position: { x, y } });
      }
      await rest(page);
      await send();
      stays(`${where} 장소 응답을 기다리며 ${next} 눌러 접어도, 누르기 전과`, before, await settled(page));
    });
  };
  // 투어에서 표시를 누르면 그 장소에 맞춘다. 둘레의 사건을 연 채 그 표시를 다시 눌러 접을 때도 그렇다
  const foldsInTour = async () => {
    const { hash, id } = backs[1], page = await openInOrder(hash, [1280, 820]), sheet = page.locator(`[data-node-sheet="${id}"]`), where = "1280×820 투어: 이집트의 표시를 누르고 둘레의 사건을 열어 축소한 뒤";
    await listed(page);
    const send = await hold(page, around);
    await tapLowest(page);
    await sheet.waitFor();
    const fitted = await settled(page);
    await send();
    const opened = await settled(page);
    await arrives(page, () => tapEvent(page, fitted, opened));
    await page.route(around, (route) => route.fulfill({ json: {} })); // 다시 맞춘 뒤 펼쳐지는 사건이 재는 것을 흐리지 않게
    const outside = (marks) => innerMarks(marks).filter((h) => { const [x, y] = h.split(",").map(Number); return Math.hypot(x - marks.width / 2, y - marks.height / 2) > 150; }).length; // 둘레의 사건(80px)보다 먼 표시
    // 맞춘 지도에는 이집트만 있다. 다른 표시가 들어올 때까지 축소해야 다시 맞춘 것을 안다
    let wide = fitted;
    for (let i = 0; i < 6 && outside(wide) <= outside(fitted); i++) { await page.locator("canvas.maplibregl-canvas").press("Minus"); wide = await settled(page); }
    const box = await page.locator("canvas.maplibregl-canvas").boundingBox();
    ok(`${where} 다른 표시가 지도에 더 들어와 있다`, outside(wide) > outside(fitted), `사건보다 먼 표시 ${outside(fitted)}곳 → ${outside(wide)}곳`);
    const folded = await arrives(page, async () => { await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await sheet.waitFor(); });
    stays(`${where} 그 표시를 다시 누르면 그 장소에 맞춘다. 처음 누른 때와`, fitted, folded);
    await snap("15-fold-tour", page);
  };
  // 정차지를 고르지 않고 확대한 지도도, 검색에서 연 사건의 창을 열고 닫는 동안 그대로 있다
  const closesUnpicked = async (size) => {
    const page = await openInOrder("#/person/david", size);
    await listed(page);
    await settled(page);
    await zoomIn(page);
    const before = await zoomIn(page), where = `${size.join("×")} 다윗: 장소를 고르지 않고 확대한 지도에서`;
    stays(`${where} 검색으로 사건을 열어도`, before, await arrives(page, () => search(page, "골리앗", "authored-david-goliath-gath")));
    stays(`${where} 검색으로 연 사건을 닫아도`, before, await arrives(page, () => closeSheet(page)));
  };
  // 장소 응답을 기다리는 동안 목록에서 고르고 그 여정 번호를 누르면, 응답이 온 뒤의 첫 맞춤도 고른 장소를 가운데에 둔다
  const tapsNumberEarly = async (size) => {
    const page = await openInOrder("favicon.svg", size), send = await hold(page, places), covered = coveredAt(page.viewportSize());
    await page.route(around, (route) => route.fulfill({ json: {} }));
    await page.goto(`${BASE}/#/person/david`);
    await listed(page);
    const name = page.locator("[data-open-place]", { hasText: "시글락" }).first(), id = await name.getAttribute("data-open-place");
    await name.locator("xpath=../..").click({ position: { x: 5, y: 5 } });
    await settled(page);
    const box = await page.locator("canvas.maplibregl-canvas").boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + (box.height - covered) / 2);
    await page.locator(`[data-node-sheet="${id}"]`).waitFor();
    await send();
    ok(`${size.join("×")} 다윗: 장소 응답을 기다리며 목록에서 고르고 그 여정 번호를 누르면, 응답이 와도 고른 장소가 보이는 지도의 가운데에 있다`, inMiddle(await settled(page), covered));
    await snap(`15-number-${size[0]}`, page);
  };
  const MACHAERUS = "authored-place-machaerus"; // 마케루스. 둘레에 다른 표시가 없어, 가운데를 눌러 어디인지 안다
  const pickMachaerus = (page) => page.locator(`[data-open-place="${MACHAERUS}"]`).first().locator("xpath=../..").click({ position: { x: 5, y: 5 } });
  // 장소를 고른 투어로 뒤로 온 뒤 목록에서 다른 정차지를 고르면, 앞 장소의 응답이 그 뒤에 와도 새로 고른 정차지가 가운데에 남는다. 지도가 늦게 떠, 고른 뒤에야 앞 장소를 묻기 시작해도 그렇다
  const picksAfterBack = async (beforeMap) => {
    const { hash, id, leave, left } = backs[1], page = await openInOrder(hash, [1280, 820]), middle = async () => { const box = await page.locator("canvas.maplibregl-canvas").boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); };
    await page.route(around, (route) => route.fulfill({ json: {} }));
    await listed(page);
    await tapLowest(page);
    await page.locator(`[data-node-sheet="${id}"]`).waitFor();
    await page.getByRole("button", leave).click();
    await left(page).waitFor();
    const send = !beforeMap && (await hold(page, places)), asked = page.waitForRequest(places), release = beforeMap && (await holdFrames(page, true));
    await page.goBack();
    await listed(page);
    if (beforeMap) { await pickMachaerus(page); await arrives(page, () => release(0)); }
    else { await asked; await settled(page); await pickMachaerus(page); await rest(page); await send(); await settled(page); }
    await snap(`15-after-back${beforeMap ? "-late-map" : ""}`, page);
    await middle();
    const found = await page.locator(`[data-node-sheet="${MACHAERUS}"]`).waitFor({ timeout: 5000 }).then(() => true, () => false);
    ok(`1280×820 투어의 이집트를 고르고 투어 목록에 갔다가 뒤로 와 ${beforeMap ? "지도가 뜨기 전에" : "장소 응답을 기다리며"} 목록에서 마케루스를 고르면, 이집트의 응답이 와도 마케루스가 가운데에 있다`, found);
  };
  // 거꾸로, 정차지를 고른 뒤에 연 장소는 그 장소에 맞춘다. 다른 화면에 갔다가 뒤로 와 지도가 새로 떠도 그렇다. 정차지를 고르지 않고 연 것과 견준다
  const opensAfterPick = async () => {
    const { hash, id } = backs[1];
    const [plain, picked, back] = await each(["그냥", "고른 뒤", "갔다 오기"], async (how) => {
      const page = await openInOrder(hash, [1280, 820]);
      await page.route(around, (route) => route.fulfill({ json: {} }));
      await listed(page);
      await settled(page);
      if (how !== "그냥") { await pickMachaerus(page); await settled(page); }
      const opened = await arrives(page, () => search(page, "이집트", id));
      if (how !== "갔다 오기") return opened;
      await page.getByRole("button", { name: "성경책", exact: true }).click();
      await page.waitForURL(/#\/books$/);
      return arrives(page, async () => { await page.goBack(); await listed(page); });
    });
    stays("1280×820 투어: 목록에서 마케루스를 고른 뒤 검색으로 이집트를 열어도, 고르지 않고 연 것과", plain, picked);
    stays("1280×820 투어: 목록에서 마케루스를 고른 뒤 검색으로 이집트를 열고 성경책에 갔다가 뒤로 와도, 고르지 않고 연 것과", plain, back);
  };
  /** 다음에 여는 화면부터, now 면 지금 화면에서 그리기를 붙잡는다. 지도는 그리기 차례가 와야 뜨므로, 목록보다 늦게 뜬다. 목록이 나온 뒤 ms 가 지나면 푸는 함수를 돌려준다 */
  const holdFrames = async (page, now = false) => {
    await (now ? page.evaluate.bind(page) : page.addInitScript.bind(page))(() => {
      const real = window.requestAnimationFrame.bind(window), held = [];
      window.requestAnimationFrame = (draw) => held.push(draw);
      window.releaseFrames = () => { window.requestAnimationFrame = real; held.splice(0).forEach((draw) => real(draw)); };
    });
    return (ms) => page.evaluate((ms) => { setTimeout(window.releaseFrames, ms); }, ms);
  };
  // 바탕 그림은 지도가 준비돼야 요청하므로, 그 응답이 온 것으로 지도가 준비된 것을 안다
  const tourOrders = async (size) => {
    const where = `${size.join("×")} 투어:`, hash = "#/tour/gospel-of-jesus";
    const [plain, late] = await each([{}, { first: tiles, later: tourData }], async (order) => {
      const page = await openInOrder(hash, size, order);
      await listed(page);
      const marks = await settled(page);
      if (order.later) return { marks };
      await wholeView(page, async () => {});
      const back = await settled(page);
      await snap(`11-order-tour-${size[0]}`, page);
      return { marks, back };
    });
    allInside(where, plain.marks);
    sameMarks(`${where} 지도가 준비된 뒤에 투어가 와도`, plain.marks, late.marks);
    sameMarks(`${where} 다른 투어에 갔다가 돌아와도`, plain.marks, plain.back);
  };
  /** 투어 목록에서 예수의 생애를 골라, 지도가 숨은 채 준비되고 개요가 나올 때까지 기다린다 */
  const toOverview = async (page) => {
    const ready = page.waitForResponse(tiles);
    await page.getByRole("button", { name: /^예수의 생애/ }).click();
    await ready;
    await page.getByText(/^정차지 \d+곳$/).waitFor();
  };
  // 투어 목록에서 고르면 「개요」부터 열려, 지도가 숨은 채 준비되고 투어가 온다. 거기서 「여정」을 열거나 바로 재생해도 주소로 바로 연 지도와 같다
  const fromTourIntro = async (size, playing) => {
    const [plain, opened] = await each([false, true], async (intro) => {
      const page = await openInOrder(intro ? "#/tours" : "#/tour/gospel-of-jesus", size);
      if (intro) {
        await toOverview(page);
        if (!playing) await comeBack(page);
      } else {
        await listed(page);
        await settled(page);
      }
      // 재생은 첫 장소에서 멈춰 둔다. 바쁘면 재기 전에 다음 장소로 넘어간다
      if (playing) { await play(page); await page.getByRole("button", { name: "일시정지" }).click(); }
      const marks = await settled(page);
      if (intro) await snap(`11-intro-tour-${size[0]}${playing ? "-play" : ""}`, page);
      // 미뤄 둔 맞춤은 처음 보일 때 한 번뿐이다. 탭을 열 때마다 맞추면 확대한 것이 풀린다
      if (intro && !playing) {
        await page.locator("[data-open-place]").nth(3).locator("xpath=../..").click({ position: { x: 5, y: 5 } });
        await settled(page);
        await zoomIn(page);
        const zoomed = await zoomIn(page);
        await leave(page);
        await comeBack(page);
        sameMarks(`${size.join("×")} 투어: 개요를 보다가 연 여정에서 장소를 골라 확대하고 연표에 다녀와도`, zoomed, await settled(page));
      }
      return marks;
    });
    sameMarks(`${size.join("×")} 투어: 목록에서 골라 개요를 보다가 ${playing ? "재생해도, 바로 연 여정에서 재생한 것과" : "여정을 열어도, 바로 연 것과"}`, plain, opened);
  };
  // 전체 맞춤이 움직이는 도중에 지도가 숨으면 목표까지 바로 간다. 작아진 지도에서 마저 움직이면 다른 곳에 멈춘다
  const leavesMidway = async (size) => {
    const page = await openInOrder("#/tour/gospel-of-jesus", size, { stoppable: true });
    await listed(page);
    const plain = await settled(page);
    await wholeView(page, () => stopClock(page));
    await untilMoving(page);
    await leave(page);
    await page.clock.resume();
    await rest(page);
    await comeBack(page);
    sameMarks(`${size.join("×")} 투어: 전체 맞춤이 움직이는 도중에 연표에 다녀와도`, plain, await settled(page));
    await snap(`12-midway-${size[0]}`, page);
  };
  // 소개나 개요를 보다가 여정을 열면 지도가 미끄러지지 않고 처음부터 그 자리에 있다. 맞춤이 미끄러지는 시간(600ms)의 절반 안에서 시계를 멈춰 두고 잰다
  const opensInPlace = async (tour) => {
    const page = await openInOrder(tour ? "#/tours" : "#/person/daniel/intro", [1280, 820], { stoppable: true, ...(!tour && { first: places }) });
    if (tour) await toOverview(page);
    else await page.getByText("다니엘의 여정", { exact: true }).waitFor({ state: "attached" });
    await rest(page);
    await stopClock(page);
    await comeBack(page);
    let now = await allMarks(page);
    for (let i = 0, before = ""; i < 18 && (!now.at.length || before !== String(now.at)); i++) {
      before = String(now.at);
      await page.clock.runFor(16);
      await page.waitForTimeout(250 + 50 * i); // 표시를 만드는 데는 진짜 시간이 걸린다
      now = await allMarks(page);
    }
    await page.clock.resume();
    sameMarks(`1280×820 ${tour ? "투어: 개요" : "다니엘: 소개"}를 보다가 여정을 열자마자 이미 멈춘 뒤와`, await settled(page), now);
  };
  const journeyFails = async (size) => {
    const page = await openInOrder("#/person/daniel", size, { first: places, broke: journey });
    const marks = await settled(page);
    allInside(`${size.join("×")} 다니엘: 여정 응답이 오류여도`, marks);
    ok(`${size.join("×")} 다니엘: 여정 응답이 오류면 목록 없이 지도만 있다`, marks.width === size[0] && (await page.locator("[data-open-place]").count()) === 0, `지도 폭 ${marks.width}`);
    await snap(`11-journey-broken-${size[0]}`, page);
  };
  // 폰을 돌려 목록의 자리가 바뀌는 것은 다시 맞출 때가 아니다. 사용자가 확대해 둔 배율이 전체 보기로 돌아가지 않는다
  const zoomedTurns = async () => {
    const page = await open("#/person/daniel", { phone: true });
    await listed(page);
    await settled(page);
    await page.locator("[data-open-place]").first().locator("xpath=../..").click({ position: { x: 5, y: 5 } });
    const whole = await stopAtCenter(page, 844 * 0.42);
    const canvas = page.locator("canvas.maplibregl-canvas");
    for (let i = 0; i < 2; i++) { await canvas.press("Equal"); await settled(page); }
    const spread = async () => (await settled(page)).at.length;
    const zoomed = await spread();
    await page.setViewportSize({ width: 844, height: 390 });
    const turned = await stopAtCenter(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const back = await stopAtCenter(page, 844 * 0.42), after = await spread();
    ok("인물의 지도를 확대하고 폰을 돌렸다 세워도 고른 장소가 가운데에 있고 표시가 확대한 그대로다", whole.found && turned.found && back.found && after === zoomed, `가운데 ${whole.found}·${turned.found}·${back.found} · 표시 ${zoomed}곳 → ${after}곳`);
  };

  // 바쁜 컴퓨터에서는 지도가 목록보다 한참 늦게 떠 그때부터 맞추기 시작한다. 그래도 같은 자리에 멈추고, 움직이는 도중에 재지 않는다
  const drawsLate = async () => {
    const [plain, late] = await each([false, true], async (hold) => {
      const page = await open("favicon.svg");
      const release = hold && (await holdFrames(page));
      await page.goto(`${BASE}/#/tour/gospel-of-jesus`);
      await listed(page);
      if (hold) await release(1600);
      return settled(page);
    });
    sameMarks("1280×820 투어: 지도가 목록보다 늦게 떠도", plain, late);
  };

  const sizes = [[1280, 820], [640, 360]];
  const all = [...sizes, [390, 844]];
  await Promise.all([
    ...sizes.flatMap((size) => [personOrders(size), tourOrders(size), inTurn(() => journeyFails(size))]), drawsLate(), inTurn(zoomedTurns),
    ...sizes.flatMap((size) => backs.map((back) => backToPlace(size, back))),
    ...moves.map((m) => whileMoving(...m)),
    fromHiddenMap([1280, 820]), fromHiddenMap([390, 844]), inTurn(() => keepsZoom([390, 844])), inTurn(() => keepsZoom([640, 360], [360, 640])), keepsZoomOnSwitch([1280, 820]), keepsZoomOnSwitch([390, 844], [844, 390]),
    ...all.map(whileAway), turnsWhileAway([1280, 820], [1100, 820]), turnsWhileAway([640, 360], [360, 640]), pickedWhileAway([1280, 820]),
    ...all.map((size) => looksAtEvent(size)), looksAtEvent([390, 844], true), eventBeforeMap([390, 844]), eventBeforeMap([1280, 820]),
    ...all.flatMap((size) => [fromTourIntro(size, false), fromTourIntro(size, true)]),
    each(all, leavesMidway), each([false, true], opensInPlace),
    opensWhereTapped([1280, 820]), opensWhereTapped([390, 844]), picksTapped([1280, 820]),
    ...all.map(closesWhereTapped), reopensWhereTapped([1280, 820]), reopensWhereTapped([390, 844]), foldsWhereTapped(), inTurn(foldsInTour), inTurn(() => closesUnpicked([1280, 820])), inTurn(() => closesUnpicked([390, 844])), inTurn(() => tapsNumberEarly([1280, 820])), inTurn(() => tapsNumberEarly([390, 844])), each([false, true], picksAfterBack), opensAfterPick(),
  ]);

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
    const [still, moving, uneven] = await each([[false], [true], [false, true]], (how) => drag(...how));
    const want = inner(still.dragged);
    ok("세운 폰에서 지도를 손으로 민 뒤 창 높이가 바뀌면 고른 장소로 돌아가지 않고 보던 곳이 그대로 있다", want.length > 3 && kept(want, still.picked) < want.length && kept(want, still.after) === want.length, `민 뒤 ${want.length}곳 · 밀기 전과 같은 ${kept(want, still.picked)}곳 · 높이가 바뀐 뒤 ${kept(want, still.after)}곳`);
    ok("세운 폰에서 지도를 미는 도중에 창 높이가 바뀌어도 밀기가 끊기지 않고, 손을 떼면 보이는 지도에 맞춰진다", want.length > 3 && kept(want, moving.after) === want.length, `민 뒤에 바꿨을 때 ${want.length}곳 · 도중에 바꿨을 때 ${kept(want, moving.after)}곳`);
    ok("지도의 높이가 소수인 세운 폰에서도 지도를 밀면 손을 따라 끝까지 움직인다", want.length > 3 && kept(want, uneven.dragged) === want.length, `높이가 정수일 때 ${want.length}곳 · 소수일 때 ${kept(want, uneven.dragged)}곳`);
  };

  // 세운 폰은 여정이 와도 지도 크기가 그대로다. 여정을 기다리며 지도를 미는 도중에 와도 손을 따라 끝까지 움직인다
  const journeyWhileDragging = async () => {
    const [still, moving] = await each([false, true], async (during) => {
      const page = await openInOrder("favicon.svg", [390, 844]), send = await hold(page, journey), arrived = page.waitForResponse(places);
      await page.goto(`${BASE}/#/person/david`);
      await arrived;
      const whole = await settled(page);
      // 누르고 있는 동안에는 표시를 재지 않는다. 재면서 보내는 mousemove 가 지도를 민다
      const to = async (from, until) => { for (let d = from; d <= until; d += 10) { await page.mouse.move(200 - d, 260 + d / 2); await page.waitForTimeout(30); } };
      await page.mouse.move(200, 260); await page.mouse.down();
      await to(10, 40);
      if (during) { await send(); await listed(page); }
      await to(50, 100);
      await page.waitForTimeout(300); // 손을 멈췄다가 떼어 지도가 미끄러지지 않게 한다
      await page.mouse.up();
      if (during) return { after: await settled(page) };
      const dragged = await settled(page);
      await send(); await listed(page);
      return { whole, dragged, after: await settled(page) };
    });
    const want = innerMarks(still.dragged), same = kept(want, still.whole.at);
    ok("390×844 다윗: 여정을 기다리며 지도를 밀면 표시가 따라 움직인다", want.length > 3 && same < want.length / 2, `민 뒤 ${want.length}곳 · 밀기 전과 같은 ${same}곳`);
    sameMarks("390×844 다윗: 지도를 미는 도중에 여정이 와도, 다 민 뒤에 온 것과", still.after, moving.after);
  };

  /** 보이는 지도 전체에서 지금 표시가 있는 자리들. 성기게 훑고, 찾은 표시의 둘레만 4px 마다 잰다. playing 이면 재생 카드 위에 남은 지도를 본다 */
  const look = async (page, playing = false) => page.locator("canvas.maplibregl-canvas").evaluate((c, covered) => {
    const box = c.getBoundingClientRect(), hits = new Set();
    const move = (clientX, clientY) => c.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX, clientY }));
    const hand = (dx, dy) => { move(box.x + 1, box.y + 1); move(box.x + box.width / 2 + dx, box.y + (box.height - covered) / 2 + dy); return c.style.cursor === "pointer"; };
    const w = Math.floor(box.width / 24) * 12, h = Math.floor((box.height - covered) / 24) * 12;
    for (let x = -w; x <= w; x += 12) for (let y = -h; y <= h; y += 12) {
      if (hand(x, y)) for (let dx = x - 12; dx <= x + 12; dx += 4) for (let dy = y - 12; dy <= y + 12; dy += 4) if (hand(dx, dy)) hits.add(`${dx},${dy}`);
    }
    return [...hits];
  }, playing ? await cardCovers(page) : coveredAt(page.viewportSize()));
  /** 멈춘 지도에서 보이는 지도의 표시 자리 */
  const stopped = async (page, playing) => { await settled(page); return look(page, playing); };
  /** 인물의 장소 응답이 온 뒤, 멈춘 지도의 표시 자리 */
  const placed = async (page) => {
    await page.waitForFunction((re) => performance.getEntriesByType("resource").some((e) => new RegExp(re).test(e.name)), places.source);
    return stopped(page);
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
    const played = async (page) => { await page.getByRole("button", { name: /^투어 재생/ }).click(); await press(page, "일시정지"); return stopped(page, true); };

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
      const moved = inner(await stopped(page));
      await press(page, "연표");
      await page.waitForURL(/#\/person\/david\/timeline$/);
      await page.waitForTimeout(1000);
      await press(page, "여정");
      const back = await stopped(page);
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
      same(`${where}: 장소 응답이 한 번 실패한 뒤 다른 인물을 고르면 그 인물의 여정에 맞는다`, await direct(new URL(page.url()).hash), await stopped(page));
    };
    const tours = async () => {
      const page = await open("#/tour/gospel-of-jesus", { phone });
      await page.getByText(/^사건 \d+개 · 📖/).waitFor();
      const whole = inner(await stopped(page)), playing = inner(await played(page));
      const viewed = async () => {
        const page = await overview();
        await press(page, "여정");
        same(`${where}: 투어의 개요를 본 뒤 여정을 열면 바로 연 투어와 표시 자리가 같다`, whole, await stopped(page));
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

  // 여정에서 고른 장소는 다른 탭이나 화면에 갔다가 돌아와도 보이는 지도의 가운데에 있다. 숨은 지도는 작아지므로(400×300), 움직이는 도중에 숨거나 보이게 되면 가운데가 어긋난다
  const pickedThenAway = async (phone) => {
    const where = phone ? "세운 폰" : "컴퓨터", shot = `12-away-${phone ? "phone" : "wide"}`, ZIKLAG = 8;
    /** 투어의 여정을 열고 시계를 멈출 수 있게 한 뒤, 첫 맞춤이 끝나기를 기다린다 */
    const opened = async () => {
      const page = await open("#/tour/gospel-of-jesus", { phone }), clock = await slowable(page);
      await page.reload();
      await page.getByText(/^사건 \d+개 · 📖/).waitFor();
      await stopped(page);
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
      const hits = inner(await stopped(page));
      ok(`${where}: 고른 ${name}이 보이는 지도의 가운데에 있다`, hits.includes("0,0"));
      return hits;
    };
    const bethlehem = inTurn(async () => stayed((await opened()).page, BETHLEHEM, "베들레헴"));
    const ziklag = inTurn(async () => { const page = await open("#/person/david", { phone }); await placed(page); return stayed(page, ZIKLAG, "시글락"); });
    const still = async (what, page, want = bethlehem) => same(`${where}: ${what} 고른 장소가 그대로 가운데에 있다`, await want, await stopped(page));
    const onTheWay = async (what, page, playing) => { const now = await look(page, playing), want = await bethlehem; ok(`${where}: ${what} 때 지도는 고른 장소에 있지 않다`, kept(want, now) < want.length, `견줄 곳 ${want.length} · 같은 곳 ${kept(want, now)}`); };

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
      await onTheWay(`재생하다가 연표로 가 ${event ? "사건을 열" : "곧바로 돌아올"}`, page, true);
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
        await stopped(page);
        const came = page.waitForResponse(journey);
        release();
        await came;
        await page.unroute(journey);
        await page.waitForTimeout(500);
        return stopped(page);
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
  await Promise.all([...[...[[320, 568], [360, 640], [390, 844], [568, 320], [640, 360]].map((size) => () => buttonsApart(size)), wholeViewTurns, ...turns.map((t) => () => turnsWhilePlaying(...t)), ...[[360, 640], [390, 844], [360, 640, "모션 줄임"], [640, 360], [640, 360, "모션 줄임"], [844, 390]].map(([width, height, reduced]) => async () => {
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
  }), heightChanges, heightThenPick, ...lying.map((l) => () => playsLying(...l)), ...upright.map((u) => () => playsUpright(...u)), () => popupWhilePlaying([390, 844]), () => popupWhilePlaying([844, 390])].map(inTurn), heightAfterDrag(), journeyWhileDragging()]);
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
