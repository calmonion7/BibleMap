// 이야기(테마 투어): 목록 → 투어마다 첫 장면 → 앞뒤로 넘기기 → 움직이는 장면 → 끝내기 → 연표, 폰, 눕힌 폰과 세운 폰과 컴퓨터의 재생 카드.
// 사용:  node .claude/skills/verify-biblemap/scripts/story-flow.mjs --base http://localhost:4380 --out <캡처 폴더>
import { drive, inTurn, playTour } from "./lib.mjs";

/** 재생 카드에 있는 것들이 멈춘 뒤의 자리. 그림은 칸이 아니라 그려진 크기로 잰다 */
async function cardAt(page) {
  const read = () => page.evaluate(() => {
    const card = document.querySelector('[aria-label="재생 종료"]').parentElement.parentElement, panel = card.querySelector("[data-sketch-panel]");
    const box = (e, dx = 0, dy = 0) => { const r = e.getBoundingClientRect(); return { left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy }; };
    const title = [...card.querySelectorAll("span")].find((e) => /^\d+\/\d+$/.test(e.textContent)).parentElement;
    const at = { map: box(document.querySelector("canvas.maplibregl-canvas")), card: box(card), text: box(title.parentElement), parts: { 제목: box(title) } };
    for (const b of card.querySelectorAll("button")) at.parts[b.getAttribute("aria-label")] = box(b);
    if (!panel) return at;
    const frame = panel.querySelector("iframe"), moving = frame?.contentDocument?.querySelector("#stage svg");
    if (frame) {
      at.parts["움직이는 장면의 틀"] = box(frame);
      if (!moving) return null;
      at.picture = box(moving, at.parts["움직이는 장면의 틀"].left, at.parts["움직이는 장면의 틀"].top);
    } else {
      const still = panel.querySelector('svg[viewBox="0 0 120 64"]');
      if (!still) return null;
      const r = at.still = box(still), w = r.right - r.left, h = r.bottom - r.top, k = Math.min(w / 120, h / 64);
      at.picture = { left: r.left + (w - 120 * k) / 2, right: r.right - (w - 120 * k) / 2, top: r.top + (h - 64 * k) / 2, bottom: r.bottom - (h - 64 * k) / 2 };
    }
    const [desc, source] = panel.lastElementChild.children;
    Object.assign(at.parts, { 그림: at.picture, "그림 설명": box(desc), 출처: box(source) });
    return at;
  });
  let seen = await read();
  for (let i = 0, still = 0; i < 100 && still < 3; i++) {
    await page.waitForTimeout(200);
    const now = await read();
    still = now && JSON.stringify(now) === JSON.stringify(seen) ? still + 1 : 0;
    seen = now;
  }
  return seen;
}
/** 지도의 왼쪽 위 끝에서 잰 자리. Playwright 는 누르기를 거듭 시도할 때 단추를 화면 끝에 맞추느라 앱 화면 전체를 밀 수 있다. 누른 뒤의 자리를 다른 때나 다른 화면의 것과 견줄 때는 이것으로 한다 */
const onMap = ({ map }, { left, top, right, bottom }) => ({ left: left - map.left, top: top - map.top, right: right - map.left, bottom: bottom - map.top });

const seq = (page, n) => page.getByText(new RegExp(`^${n}/\\d+$`)).waitFor();
/** 투어를 그 화면 크기로 처음부터 연다 */
async function openAt(open, id, [width, height], opt = {}) {
  const page = await open(`#/tour/${id}`, opt);
  await page.setViewportSize({ width, height });
  await page.reload();
  return page;
}
/** 카드에 있어야 하는데 없거나, 지도나 카드 밖으로 나가 잘린 것 */
function cutOff(at) {
  const beyond = (b, o) => b.left < o.left - 0.5 || b.right > o.right + 0.5 || b.top < o.top - 0.5 || b.bottom > o.bottom + 0.5;
  return ["그림", "그림 설명", "출처", "제목", "이전 정차지", "재생", "다음 정차지", "재생 종료"].filter((k) => !at.parts[k])
    .concat(Object.entries({ 카드: at.card, ...at.parts }).filter(([, b]) => beyond(b, at.map) || beyond(b, at.card)).map(([k]) => k));
}

/** 가장 긴 해설: 글 칸 안에서 끝까지 민다 */
async function longNote(page, ok, where) {
  const { stops } = await (await page.request.get(new URL("/api/tour/exodus-to-conquest", page.url()).href)).json();
  const long = stops.reduce((best, s, i) => ((s.note ?? "").length > (stops[best].note ?? "").length ? i : best), 0);
  await playTour(page, ok, `${where}의 긴 해설`);
  await page.getByRole("button", { name: "일시정지" }).click();
  for (let n = 2; n <= long + 1; n++) { await page.getByRole("button", { name: "다음 정차지" }).click(); await seq(page, n); }
  await cardAt(page);
  const note = page.getByText(stops[long].note, { exact: true });
  const end = () => note.evaluate((p) => {
    const column = p.parentElement, all = document.createRange();
    all.selectNodeContents(p);
    const last = [...all.getClientRects()].at(-1), c = column.getBoundingClientRect();
    const buttons = [...column.parentElement.parentElement.querySelectorAll(":scope > div > button")];
    return {
      hidden: last.bottom - c.bottom,
      free: buttons.length === 4 && buttons.every((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }),
    };
  });
  ok(`${where}의 긴 해설이 글 칸보다 길다`, (await end()).hidden > 0, JSON.stringify(await end()));
  const column = (await cardAt(page)).text;
  await page.mouse.move((column.left + column.right) / 2, (column.top + column.bottom) / 2);
  for (let i = 0; i < 20 && (await end()).hidden > 0; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(150); }
  const scrolled = await end();
  ok(`${where}의 긴 해설을 글 칸에서 끝까지 밀 수 있고 그때도 단추가 가리지 않는다`, scrolled.hidden <= 0 && scrolled.free, JSON.stringify(scrolled));
}

const MODULE = /\/assets\/davidUnitedKingdom-[^/]+\.js/;
/** 장면 모듈이 늦게 와도 카드와 글 칸은 제자리에 있다. 장면이 온 뒤의 자리를 돌려준다. page 는 서비스 워커 없이 연 다윗 투어다 */
async function moduleLate(page, ok, where, shot) {
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route(MODULE, async (route) => { await held; await route.continue(); });
  const asked = page.waitForRequest(MODULE);
  await page.getByRole("button", { name: "투어 재생" }).click();
  await asked;
  await page.getByRole("button", { name: "일시정지" }).click();
  const waiting = await cardAt(page);
  await shot(page);
  release();
  await page.locator("[data-sketch-panel]").waitFor();
  const came = await cardAt(page), at = ({ card, text }) => JSON.stringify({ card, text });
  ok(`${where}장면을 기다리는 동안과 온 뒤에 카드와 글 칸의 자리와 크기가 같다`, !waiting.picture && !!came.picture && at(waiting) === at(came), `${at(waiting)} → ${at(came)}`);
  return came;
}
/** 장면 모듈이 오지 않아도 카드와 글 칸은 제자리(came)에 있고 단추를 쓸 수 있다 */
async function moduleLost(page, ok, where, came, shot) {
  await page.route(MODULE, (route) => route.abort());
  const lost = page.waitForEvent("requestfailed", (r) => MODULE.test(r.url()));
  await page.getByRole("button", { name: "투어 재생" }).click();
  await lost;
  await page.getByRole("button", { name: "일시정지" }).click();
  await page.getByRole("button", { name: "다음 정차지" }).click(); await seq(page, 2);
  const alone = await cardAt(page), card = (at) => JSON.stringify(onMap(at, at.card)), text = onMap(alone, alone.text), want = onMap(came, came.text);
  // 글의 길이가 달라 글 칸의 위 끝은 정차지마다 다르다
  ok(`${where}장면이 오지 않아도 글은 그 자리에 있고 단추를 쓸 수 있다`, !alone.picture && card(alone) === card(came) && ["left", "right", "bottom"].every((k) => text[k] === want[k]), JSON.stringify(alone));
  await shot(page);
  await page.getByRole("button", { name: "재생 종료" }).click();
  await page.getByRole("button", { name: "투어 재생" }).waitFor();
}

/** 눕힌 폰에서는 카드가 낮아, 그림을 왼쪽에 글과 단추를 오른쪽에 둔다. 아무것도 지도 밖으로 잘리지 않고 카드 위로 지도가 남는다. 화면마다 따로 할 일(함수)을 돌려준다 */
function lyingPhone({ open, ok, snap }) {
  const lie = (id, size, opt = {}) => openAt(open, id, size, { phone: true, ...opt });
  const beside = (at) => at.picture.right <= at.text.left && at.parts["그림 설명"].right <= at.text.left;

  const sizes = [[640, 360, 100], [844, 390, 100], [568, 320, 60]].map(([width, height, least]) => async () => {
    const page = await lie("david-united-kingdom", [width, height]);
    await playTour(page, ok, `${width}×${height}`);
    await page.getByRole("button", { name: "일시정지" }).click();
    for (const [n, kind] of [[1, "움직이는 장면"], [2, "손그림"]]) {
      if (n > 1) { await page.getByRole("button", { name: "다음 정차지" }).click(); await seq(page, n); }
      const at = await cardAt(page), where = `${width}×${height} ${kind}`;
      ok(`${where}: 이 정차지의 그림이 ${kind}이다`, ("움직이는 장면의 틀" in at.parts) === (n === 1));
      const out = cutOff(at);
      ok(`${where}: 카드, 그림, 설명, 출처, 제목, 단추가 모두 지도 안에 있다`, out.length === 0, `밖이거나 없는 것: ${out.join(", ")} ${JSON.stringify(at)}`);
      ok(`${where}: 그림이 글 칸 왼쪽에 있고 설명과도 겹치지 않는다`, beside(at) && at.picture.bottom <= at.parts["그림 설명"].top, JSON.stringify(at));
      ok(`${where}: 단추가 글 칸 아래에 있다`, at.parts["재생"].top >= at.text.bottom, JSON.stringify(at));
      const tall = at.picture.bottom - at.picture.top;
      ok(`${where}: 그림 높이가 ${least}px 이상이다`, tall >= least, `${tall.toFixed(1)}px`);
      ok(`${where}: 카드 위로 지도가 50px 이상 남는다`, at.card.top - at.map.top >= 50, `${(at.card.top - at.map.top).toFixed(1)}px`);
      await snap(`4-lying-${width}x${height}-${n}`, page);
    }
  });

  const note = async () => {
    const page = await lie("exodus-to-conquest", [640, 360]);
    await longNote(page, ok, "눕힌 폰");
    await snap("5-lying-long-note", page);
  };

  // 재생하다가 돌려도 움직이는 장면은 처음부터 다시 나오지 않는다
  const turned = async () => {
    const page = await lie("david-united-kingdom", [640, 360]);
    await playTour(page, ok, "눕힌 폰에서 돌리기");
    const frame = page.locator("[data-sketch-panel] iframe");
    await frame.contentFrame().locator("svg path").first().waitFor({ state: "attached" });
    await frame.evaluate((f) => { f.dataset.first = "yes"; f.contentDocument.documentElement.dataset.first = "yes"; });
    const same = () => frame.evaluate((f) => f.dataset.first === "yes" && f.contentDocument.documentElement.dataset.first === "yes");
    for (const [width, height, where, right] of [[360, 640, "세우면 그림이 글 위에", (at) => at.picture.bottom <= at.parts["제목"].top], [640, 360, "다시 눕히면 그림이 글 왼쪽에", beside]]) {
      await page.setViewportSize({ width, height });
      const at = await cardAt(page);
      ok(`재생하다가 ${where} 있다`, right(at), JSON.stringify(at));
      ok(`재생하다가 ${where} 있고, 움직이는 장면은 새로 만들어지지 않는다`, (await same()) && (await page.getByRole("button", { name: "일시정지" }).isVisible()) && (await page.getByText(/^1\/\d+$/).isVisible()));
      await snap(`6-turned-${width}x${height}`, page);
    }
  };

  // 장면 모듈이 늦게 오거나 오지 않아도 글과 단추는 제자리에 있다
  const modules = async () => {
    const fresh = () => lie("david-united-kingdom", [640, 360], { worker: false });
    const came = await moduleLate(await fresh(), ok, "", (p) => snap("7-module-late", p));
    await moduleLost(await fresh(), ok, "", came, (p) => snap("7-module-lost", p));
  };
  return [...sizes, note, turned, modules];
}

/** 세운 폰과 컴퓨터에서는 그림이 글 위에 있다. 카드 높이가 정해져 있어 정차지가 바뀌어도 그대로이고, 그림은 남은 높이에 전체가 들어간다. 화면마다 따로 할 일(함수)을 돌려준다 */
function standing({ open, ok, snap }) {
  const sizes = [[320, 568, 60], [360, 640, 100, 140], [390, 844, 150], [1280, 820, 150], [1280, 600, 80], [1280, 900, 150]].map(([width, height, least, left = 50]) => async () => {
    const page = await openAt(open, "david-united-kingdom", [width, height], { phone: width < 768 }), tops = [];
    await playTour(page, ok, `${width}×${height}`);
    await page.getByRole("button", { name: "일시정지" }).click();
    for (const [n, kind] of [[1, "움직이는 장면"], [2, "손그림"]]) {
      if (n > 1) { await page.getByRole("button", { name: "다음 정차지" }).click(); await seq(page, n); }
      const at = await cardAt(page), where = `${width}×${height} ${kind}`, tall = at.picture.bottom - at.picture.top, above = at.card.top - at.map.top;
      tops.push(above);
      ok(`${where}: 이 정차지의 그림이 ${kind}이다`, !at.still === (n === 1));
      ok(`${where}: 카드, 그림, 설명, 출처, 제목, 단추가 모두 지도 안에 있다`, cutOff(at).length === 0, `밖이거나 없는 것: ${cutOff(at).join(", ")} ${JSON.stringify(at)}`);
      ok(`${where}: 그림이 설명과 겹치지 않고 글 칸 위에 있다`, at.picture.bottom <= at.parts["그림 설명"].top && at.parts["출처"].bottom <= at.text.top, JSON.stringify(at));
      ok(`${where}: 단추가 글 칸 아래에 있다`, at.parts["재생"].top >= at.text.bottom, JSON.stringify(at));
      ok(`${where}: 그림 높이가 ${least}px 이상이다`, tall >= least, `${tall.toFixed(1)}px`);
      ok(`${where}: 카드 위로 지도가 ${left}px 이상 남는다`, above >= left, `${above.toFixed(1)}px`);
      // 움직이는 장면은 틀이 더 높으면 위아래가 검은 띠가 되고, 손그림은 scripts/render_scene.py 가 svg 상자를 그대로 찍는다
      const frame = at.still ?? at.parts["움직이는 장면의 틀"], ratio = (frame.right - frame.left) / (frame.bottom - frame.top);
      ok(`${where}: 그림의 틀에 빈 띠가 없다(${at.still ? "120:64" : "2:1"})`, Math.abs(ratio - (at.still ? 120 / 64 : 2)) < 0.01, `${ratio.toFixed(3)} ${JSON.stringify(frame)}`);
      await snap(`8-standing-${width}x${height}-${n}`, page);
    }
    ok(`${width}×${height}: 정차지가 바뀌어도 카드의 위 끝이 같다`, tops[0] === tops[1], tops.join(" → "));
  });
  // 높은 컴퓨터 창에서는 가장 긴 해설도 밀지 않고 다 보인다
  const notes = [["세운 폰", [360, 640]], ["낮은 컴퓨터 창", [1280, 600]]].map(([where, size]) => async () => {
    const page = await openAt(open, "exodus-to-conquest", size, { phone: where === "세운 폰" });
    await longNote(page, ok, where);
    await snap(`9-standing-long-note-${size[0]}`, page);
  });
  const modules = async () => {
    const stand = () => openAt(open, "david-united-kingdom", [360, 640], { phone: true, worker: false });
    const came = await moduleLate(await stand(), ok, "세운 폰: ", (p) => snap("9-standing-module-late", p));
    await moduleLost(await stand(), ok, "세운 폰: ", came, (p) => snap("9-standing-module-lost", p));
  };
  return [...sizes, ...notes, modules];
}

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

  await Promise.all([...lyingPhone({ open, ok, snap }), ...standing({ open, ok, snap })].map(inTurn));
});
