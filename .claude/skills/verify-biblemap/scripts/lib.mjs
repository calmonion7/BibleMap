// 구동 스크립트가 함께 쓰는 것: 인자, 바깥 주소 대신하기, 단언, 캡처, 끝내기, 여러 화면을 나눠 열기.
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]; };
// 지도 바탕 그림(ArcGIS)과 글꼴(protomaps)은 바깥에서 온다. 인터넷 없이도 같은 결과가 나오게 대신 준다. 그래서 바탕 그림은 확인하지 않고, 지도 위의 글자는 이 Mac 의 글꼴로 보인다
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4ceLEfwAIDANYH/+28wAAAABJRU5ErkJggg==", "base64");
const outside = (route) => (/\.pbf/.test(route.request().url()) ? route.fulfill({ contentType: "application/x-protobuf", body: Buffer.alloc(0) }) : /MapServer\/tile/.test(route.request().url()) ? route.fulfill({ contentType: "image/png", body: TILE }) : route.abort());

// 한 브라우저에 지도를 많이 띄우면 컴퓨터가 바쁠 때 화면이 10초 넘게 멈춘다. 그사이 투어가 저절로 넘어가거나 클릭이 시간 초과되어, 앱이 맞아도 확인이 때에 따라 실패한다
const AT_ONCE = 6, waiting = [], opened = new AsyncLocalStorage();
let busy = 0;
// 다 본 화면도 바로 닫으면 그 뒤에 늦게 나는 화면 오류와 실패한 요청을 놓친다. 앱이 한 번 거는 타이머는 재생의 머무는 시간을 빼면 길어야 4초(다시 받기)라 그보다 길게 둔다
const LATE = 5_000, leaving = [];
/** 다 본 화면을 늦은 오류까지 본 뒤에 닫는다. 기다리지 않고 바로 다음 일을 해도 된다. 남은 것은 drive 가 끝내기 전에 기다린다. 시간은 그 화면의 타이머로 재므로, 바빠서 밀린 화면에서도 먼저 걸린 타이머가 다 돈 뒤에 닫는다. 그래서 시계를 멈춘 화면은 풀고 나서 부른다 */
export function closeLater(page) {
  const gone = page.evaluate((ms) => new Promise((done) => { setTimeout(done, ms); }), LATE).then(() => page.context().close());
  gone.catch(() => {}); // 실패는 drive 가 기다릴 때 알린다
  leaving.push(gone);
}
/** 여러 화면을 함께 볼 때, 일(함수)을 한 번에 AT_ONCE 개까지만 부른 차례대로 한다. 일이 끝나면 그 일이 연 화면을 closeLater 로 닫고 다음 일을 한다. 일 안에서 다시 부르면 서로 기다리다 멈출 수 있으니 부르지 않는다 */
export async function inTurn(work) {
  if (busy < AT_ONCE) busy++; else await new Promise((go) => waiting.push(go));
  const mine = [], result = await opened.run(mine, work);
  mine.forEach(closeLater);
  if (waiting.length) waiting.shift()(); else busy--;
  return result;
}

/** 한 번의 구동. work 는 { BASE, open, ok, snap } 을 받는다. 하나라도 실패하면 1 로 끝난다 */
export async function drive(name, fallbackBase, work) {
  const BASE = arg("--base", process.env.BASE || fallbackBase), OUT = arg("--out", "");
  let failed = 0, passed = 0, last = null;
  const broken = new Set();
  const ok = (what, cond, detail = "") => { cond ? passed++ : failed++; console.log(`${cond ? "✓" : "✗"} ${what}${!cond && detail ? ` — ${detail}` : ""}`); };
  const snap = async (n, page = last) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${n}.png`) }); } };
  const browser = await chromium.launch();
  /** 새 방문자로 연다. 소개 영상은 꺼 둔다(intro: true 면 켠 채로). page.route 로 응답을 붙잡을 화면은 worker: false — 서비스 워커를 거친 요청은 page.route 에 잡히지 않는다. page.route 로 일부러 500 을 내는 주소는 broke 에 적는다. 그 화면의 그 요청만 실패로 세지 않는다 */
  const open = async (hash, { phone = false, intro = false, worker = true, broke = null } = {}) => {
    const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 820 }, isMobile: phone, hasTouch: phone, locale: "ko-KR", serviceWorkers: worker ? "allow" : "block" });
    if (!intro) await ctx.addInitScript(() => location.protocol.startsWith("http") && localStorage.setItem("biblemap-intro", "off"));
    await ctx.route((u) => u.origin !== new URL(BASE).origin && /^https?:$/.test(u.protocol), outside);
    const page = last = await ctx.newPage();
    opened.getStore()?.push(page);
    page.setDefaultTimeout(45_000);
    page.on("pageerror", (e) => broken.add(`화면 오류: ${e.message.split("\n")[0]}`));
    page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400 && !(r.status() === 500 && broke?.test(r.url()))) broken.add(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });
    await page.goto(`${BASE}/${hash}`);
    return page;
  };
  try {
    await work({ BASE, open, ok, snap });
    await Promise.all(leaving);
  } catch (e) {
    ok("끝까지 써 본다", false, e.message.split("\n").slice(0, 4).join(" "));
    if (last) await snap("failed").catch(() => {});
  } finally {
    await browser.close();
  }
  ok("화면 오류와 실패한 요청이 없다", broken.size === 0, [...broken].slice(0, 5).join(" / "));
  console.log(`${name}: 통과 ${passed} · 실패 ${failed} (${BASE})`);
  process.exit(failed === 0 ? 0 : 1);
}

/** 한 인물의 여정: 목록의 첫 장소를 고르면 지도가 그리로 가고, 지도 한가운데의 표시를 누르면 그 장소가 열린다. 장소를 고른 바로 뒤에 할 일이 있으면 picked 로 준다 */
export async function walkJourney(page, ok, name, picked = async () => {}) {
  await page.getByText(`${name}의 여정`, { exact: true }).waitFor();
  const canvas = page.locator("canvas.maplibregl-canvas");
  await canvas.waitFor();
  const place = page.locator("[data-open-place]").first(), id = await place.getAttribute("data-open-place"), label = await place.innerText();
  // 줄을 누르면 고른 장소가 지도 한가운데로 온다. 표시 위에서는 손가락 모양이 된다
  await place.locator("xpath=../..").click({ position: { x: 5, y: 5 } });
  await picked();
  let hand = false, x = 0, y = 0;
  for (let i = 0; i < 60 && !hand; i++) {
    await page.waitForTimeout(500);
    // 지도는 숨은 탭에서 먼저 작게 만들어졌다가 탭이 열리면 커진다. 그래서 볼 때마다 다시 잰다
    const box = await canvas.boundingBox();
    x = box.x + box.width / 2; y = box.y + box.height / 2;
    await page.mouse.move(x + 60, y + 60); await page.mouse.move(x, y);
    hand = await canvas.evaluate((c) => c.style.cursor === "pointer");
  }
  ok(`${name}: 고른 장소(${label})의 표시가 지도 한가운데에 있다`, hand);
  await page.mouse.click(x, y);
  const sheet = page.locator(`[data-node-sheet="${id}"]`);
  await sheet.getByText(label).first().waitFor();
  ok(`${name}: 지도의 표시를 누르면 그 장소가 열린다`, true);
  return id;
}

/** 이야기 여행을 재생해 첫 장면의 그림이 나오는지 본다 */
export async function playTour(page, ok, title) {
  await page.getByRole("button", { name: "투어 재생" }).first().click();
  const panel = page.locator("[data-sketch-panel]");
  await panel.waitFor();
  await panel.locator("svg path, iframe").first().waitFor({ state: "attached" });
  ok(`${title}: 재생하면 첫 장면의 그림과 설명이 나온다`, (await page.getByText(/^1\/\d+$/).isVisible()) && (await panel.innerText()).trim().length > 5);
  return panel;
}
