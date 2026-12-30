// 서비스 워커 — 온라인이면 늘 서버 것을 쓰고, 네트워크가 실패했을 때만 저장본을 쓴다(ADR 261230-103951).
// 이 파일은 nginx가 no-cache로 내보낸다(다른 .js처럼 1년 immutable이면 고친 판이 사용자에게 닿지 않는다).
const CACHE = 'biblemap-v1'

// 가로채지 않는 것 — 다른 도메인(지도 타일·글리프), 관리화면(쿠키 잠금), 질의마다 저장본이 느는 검색, 상태 점검.
const passThrough = (url) =>
  url.origin !== self.location.origin || /^\/(review\/|api\/search$|health$)/.test(url.pathname)

// 이름에 해시가 붙거나 바뀌지 않는 파일 — 저장본 먼저.
const isImmutable = (url) => /^\/(assets|fonts)\//.test(url.pathname)

// 첫 방문의 첫 화면 파일은 서비스 워커가 켜지기 전에 받아지므로 여기서 따로 저장한다.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const res = await fetch('/')
    const html = await res.clone().text()
    await cache.put('/', res)
    await cache.addAll([...new Set(html.match(/\/assets\/[^"]+/g))])
  })())
})

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// 앱 첫 화면(/). index.html이 달라졌으면 새 배포다 — 옛 빌드의 파일과 ?v=가 다른 API 응답은 더는 안 쓰이므로 비운다.
async function appShell(request) {
  let res
  try {
    res = await fetch(request)
  } catch (err) {
    const saved = await caches.match('/', { ignoreVary: true })
    if (saved) return saved
    throw err
  }
  if (res.status === 200) {
    const saved = await caches.match('/', { ignoreVary: true })
    if (!saved || (await saved.text()) !== (await res.clone().text())) {
      await caches.delete(CACHE)
      await (await caches.open(CACHE)).put('/', res.clone())
    }
  }
  return res
}

async function fetchAndSave(event) {
  const res = await fetch(event.request)
  if (res.status === 200) {
    const copy = res.clone()
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)))
  }
  return res
}

async function networkFirst(event) {
  try {
    return await fetchAndSave(event)
  } catch (err) {
    const saved = await caches.match(event.request, { ignoreVary: true })
    if (saved) return saved
    throw err
  }
}

async function savedFirst(event) {
  return (await caches.match(event.request, { ignoreVary: true })) || fetchAndSave(event)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || passThrough(url)) return
  // 경로가 '/'일 때만 앱 첫 화면으로 되돌린다 — 장면 애니메이션 iframe도 navigate 요청이라 전부 되돌리면 장면이 깨진다.
  if (url.pathname === '/') event.respondWith(appShell(request))
  else event.respondWith(isImmutable(url) ? savedFirst(event) : networkFirst(event))
})
