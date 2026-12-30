// 홈 화면 앱: 설치 정보와 아이콘 → 한 번 본 화면을 오프라인에서 열기 → 새 배포면 새 화면 → 장면 iframe → 저장하지 않는 것.
// 사용:  node .claude/skills/verify-biblemap/scripts/pwa-flow.mjs --base http://localhost:4380 --out <캡처 폴더>
import { drive } from "./lib.mjs";

const SCENE = "/scene-anim/authored-david-goliath-gath/index.html", UNSEEN = "/scene-anim/authored-david-nathan-covenant/index.html";

await drive("pwa-flow", "http://localhost:4380", async ({ BASE, open, ok, snap }) => {
  // 없는 경로도 index.html 을 200 으로 내므로 상태 코드가 아니라 내용의 종류로 본다
  const res = await fetch(`${BASE}/manifest.json`), type = res.headers.get("content-type") ?? "";
  ok("설치 정보(manifest)가 있다", type.includes("application/json"), type);
  const manifest = await res.json();
  for (const { src, sizes } of [...manifest.icons, { src: "/icons/apple-touch-icon-180-v1.png", sizes: "180x180" }]) {
    const png = Buffer.from(await (await fetch(BASE + src)).arrayBuffer());
    const real = png.toString("latin1", 1, 4) === "PNG" ? `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}` : "png 아님";
    ok(`아이콘 ${src} 의 크기가 적힌 대로다`, real === sizes, real);
  }

  const page = await open("#/");
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15_000 });
  ok("서비스 워커가 켜진다", true);

  // 온라인에서 한 번씩 본다. 처음 연 화면의 자료는 서비스 워커가 켜지기 전에 받으므로 다시 연다
  /** 받은 응답의 저장까지 끝나기를 기다린다: 저장된 수가 1초 동안 그대로일 때. (networkidle 은 새로고침 때 끊긴 요청 때문에 오지 않는다) */
  const settle = async () => {
    const count = () => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, b) => a + b, 0));
    for (let before = -1, now = await count(); now !== before; now = await count()) { before = now; await page.waitForTimeout(1000); }
  };
  const david = page.getByRole("button", { name: /^다윗 — / }); // 인물 카드. 다시 오면 이름만 있는 「이어보기」 단추가 앞에 하나 더 생긴다
  await page.reload();
  await david.click();
  await page.waitForURL(/#\/person\/david\/intro$/);
  await page.goto(`${BASE}/#/books`);
  await page.getByRole("button", { name: "검색 열기" }).click();
  await page.getByLabel("검색어").fill("태초에 하나님이");
  await page.locator("[data-search-verse]").first().click();
  await page.locator("[data-verse-highlight]").waitFor();
  const reader = page.url();
  /** 장면을 iframe 으로 띄워 무엇이 나오는지 본다: 장면 문서 · 앱 첫 화면 · 오류 */
  const frame = (src) => page.evaluate((url) => new Promise((done) => {
    const f = document.createElement("iframe");
    f.onload = () => { const d = f.contentDocument; done(!d || !d.body ? "오류" : d.getElementById("root") && d.title === "BibleMap" ? "앱 첫 화면" : d.querySelector("svg, canvas, script") ? "장면" : "오류"); f.remove(); };
    f.src = url;
    document.body.append(f);
  }), src);
  ok("온라인에서 장면 iframe 에 장면이 나온다", (await frame(SCENE)) === "장면");
  await settle();

  // 저장본을 옛 화면으로 바꿔도 온라인이면 서버 것이 나오고 저장본도 새것이 된다
  await page.evaluate(async () => { for (const k of await caches.keys()) await (await caches.open(k)).put("/", new Response("<title>옛 배포</title>", { headers: { "Content-Type": "text/html" } })); });
  await page.goto(`${BASE}/#/`);
  await page.reload();
  await david.waitFor();
  ok("온라인이면 저장본이 아니라 서버의 새 화면이 나온다", (await page.title()) === "BibleMap");
  ok("저장본도 새 화면으로 바뀐다", await page.evaluate(async () => (await (await caches.match("/")).text()).includes('id="root"')));

  // 새 배포로 저장본이 비워졌으니 다시 한 번씩 본다
  await page.reload();
  await david.click();
  await page.waitForURL(/#\/person\/david\/intro$/);
  await settle();
  const intro = (await page.locator("body").innerText()).length;
  await page.goto(reader);
  await page.reload();
  await page.locator("[data-verse-highlight], [data-verse-id]").first().waitFor();
  await frame(SCENE);
  await settle();
  const saved = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url))))).flat().map((u) => ({ path: u.pathname, own: u.origin === location.origin })));
  ok("검색과 관리화면, 다른 도메인은 저장하지 않는다", saved.length > 5 && saved.every((s) => s.own && !/^\/(review\/|api\/search$)/.test(s.path)), JSON.stringify(saved.slice(0, 3)));

  await page.context().setOffline(true);
  ok("오프라인이다(저장하지 않은 주소는 실패한다)", await page.evaluate(() => fetch("/api/never-seen").then(() => false, () => true)));
  await page.reload();
  await page.locator("[data-verse-id]").first().waitFor();
  ok("오프라인에서 읽던 본문이 다시 열린다", (await page.locator("[data-verse-id]").count()) === 31);
  await snap("1-offline-reader");
  await page.goto(`${BASE}/#/`);
  await page.reload();
  await david.click();
  await page.waitForURL(/#\/person\/david\/intro$/);
  await page.waitForTimeout(1500);
  const offline = (await page.locator("body").innerText()).length;
  ok("오프라인에서 본 인물의 소개가 그대로 열린다", offline === intro, `글자 수 ${intro} → ${offline}`);
  await snap("2-offline-person");
  ok("오프라인에서 본 장면이 나온다", (await frame(SCENE)) === "장면");
  ok("오프라인에서 안 본 장면 자리에 앱 첫 화면이 나오지 않는다", (await frame(UNSEEN)) !== "앱 첫 화면");
});
