import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { apiGet } from './api'
import { MOBILE_BREAKPOINT, SHEET_VH } from './constants'
import { coreBounds, placesToGeoJSON, buildJourneyLineGeoJSON, buildJourneyStopsGeoJSON, journeyStopGroups, buildParablesMiraclesGeoJSON, isShortScreen, journeySheetHeight } from './mapGeo'
import { EMPTY_GEOJSON, registerEventHandlers, setupMapSources } from './mapLayers'
import { createRingController } from './mapRingController'
import { PM_TYPE_COLOR } from './theme'

// 비유·기적 필터 칩(task#249) — 지도 토글·연표 섹션(TimelineView)이 동일 순서·라벨 공유.
const PM_FILTERS = [['all', '전체'], ['parable', '비유'], ['miracle', '기적']]

// fitBounds 패딩 합이 컨테이너 실효 크기를 넘으면 maplibre가 bounds를 못 맞춰 줌을 최소로
// 클램프한다(모바일에서 지도가 성지 대신 세계축소 뷰로 튀던 선재 버그, task#251). 각 축 패딩 합을
// 컨테이너 크기의 60% 이내로 제한해 최소 40% 가시영역을 남긴다. 데스크톱(큰 컨테이너)에선 무변화.
// maplibre는 지도 자신의 padding(setCover)을 따로 더하므로 그만큼 뺀다(음수여도 합은 맞다).
function clampPadding(map, padding) {
  const c = map.getContainer()
  const w = c.clientWidth, h = c.clientHeight
  const p = typeof padding === 'number'
    ? { top: padding, bottom: padding, left: padding, right: padding }
    : { top: 0, bottom: 0, left: 0, right: 0, ...padding }
  const capAxis = (a, b, size) => {
    const max = size * 0.6
    const sum = a + b
    if (!size || sum <= max || sum === 0) return [a, b]
    const k = max / sum
    return [Math.round(a * k), Math.round(b * k)]
  }
  const [top, bottom] = capAxis(p.top, p.bottom, h)
  const [left, right] = capAxis(p.left, p.right, w)
  return { top, bottom: bottom - map.getPadding().bottom, left, right }
}

// 여정 목록이 지도 아래를 덮은 높이를 지도의 padding으로 알린다. 지도가 덮이지 않은 곳의 한가운데를 스스로 지키므로,
// 카메라를 옮기는 쪽은 목록을 몰라도 된다. padding은 여기서만 바꾼다.
// 바꾸면 진행 중인 움직임이 끊기므로 그 목표까지 함께 보내고, 같은 높이면 끊지 않게 그만둔다.
// 지도는 바뀐 크기를 조금 늦게 따라온다. 뒤이은 이동이 옛 크기로 가운데를 정하지 않게 크기부터 맞춘다.
function setCover(map, framing, playing) {
  const bottom = journeySheetHeight(window.innerWidth, window.innerHeight, playing)
  if (map.getPadding().bottom === bottom) return
  map.resize()
  map.jumpTo({ ...framing.goal, padding: { top: 0, left: 0, right: 0, bottom } })
}

// 지도를 옮긴다. 움직임이 자기 목표(goal)를 들고 다녀, 도중에 끊는 쪽이 목표까지 보낸 뒤 이어 간다(framingRef 참조).
function moveTo(map, goal) {
  map.easeTo(goal, { goal })
}

function fitTo(map, bounds, options) {
  map.fitBounds(bounds, options, { goal: map.cameraForBounds(bounds, options) })
}

// 전체 맞춤. 정차지 이동과 어느 쪽이 먼저 오든 서로를 지우지 않게, 가운데는 고른 정차지(stop, 없으면 null)가
// 정하고 배율은 전체 맞춤이 정한다.
function fitAll(map, stop, bounds, options) {
  if (!stop) { fitTo(map, bounds, options); return }
  const zoom = map.cameraForBounds(bounds, options)?.zoom
  if (zoom != null) moveTo(map, { ...stop, zoom, duration: Math.min(stop.duration, options.duration) })
}

function isHidden(map) {
  return map.getContainer().clientWidth === 0
}

// 맞춤(fit)을 지금 하거나, 지도가 숨어 있으면 slot에 미뤄 둔다. 숨은 지도(display:none)는 크기가 없어 배율과 여백을
// 정할 수 없다. 미룬 것은 보이게 될 때 isVisible effect가 미끄러지지 않고 바로 한다.
function fitWhenVisible(map, framing, slot, fit) {
  if (isHidden(map)) framing[slot] = fit
  else fit(600)
}

// 전체로 맞추는 것은 장소 응답의 맞춤(fit)이든 투어 전체(tour)든 여기서만 한다. 숨은 지도에서는 미룬다.
// fit이 있으면 카메라는 그것의 것이라 tour는 버린다. tour는 투어가 온 뒤 보이는 지도에서 한 번만 맞춘다.
// fit을 다시 맞출 까닭은 보이는 지도에서 마지막으로 맞춘 것(framed)과 견줘 정한다:
// 아직 맞춘 적이 없거나, 새 장소를 골랐거나, 지도 옆에 여정 목록이 나타나거나 없어졌을 때. 전체 보기로 돌아가는 것은 까닭이 아니다.
// 응답이 온 것이나 지도 폭으로 짐작하지 않는다: 같은 것을 다시 받거나 탭을 바꾸거나 폰을 돌려도 달라져, 사용자가 확대한 배율이 풀린다.
function frame(map, framing, { always = false, again = false } = {}) {
  const { fit, tour, framed, listed, beside } = framing
  if (!map.getContainer().clientWidth) return
  framing.tour = null
  if (!fit) { tour?.(); return }
  const due = always || !framed || (fit.place && fit.place !== framed.place) || (beside && framed.listed !== listed)
  framing.framed = { id: fit.id, place: fit.place, listed }
  if (due) fit.run(again)
}

export default function MapView({ onSelectNode, selectedNode, personId, pmEnabled = false, isVisible, journeyStops, activeStopIdx, onStopSelect, onOpenPlace, playbackIdx = null, listBeside = true, shortPhone = false }) {
  const mapContainer = useRef(null)
  const mapRef = useRef(null)
  const popupRef = useRef(null)
  // 지도 초기화 effect는 1회만 도는데 onOpenPlace는 렌더마다 새 함수 — ref로 최신 값을 읽는다.
  // (렌더 중 ref 쓰기는 금지라 effect에서 동기화 — 팝업 클릭은 렌더 이후에만 일어난다.)
  const onOpenPlaceRef = useRef(onOpenPlace)
  useEffect(() => { onOpenPlaceRef.current = onOpenPlace }, [onOpenPlace])
  // 사건 링 펼침 제어 — selection effect가 자동 펼침을 위해 공유한다.
  const expandPlaceRef = useRef(null)        // (placeId, lng, lat) => 링 fly-out
  const expandedPlaceRef = useRef(null)      // 현재 펼쳐진 장소 { id, lng, lat, events, targets }
  // stop = 고른 정차지의 카메라, goal = 지금 움직임이 닿을 카메라(easeTo 옵션). 멈춰 있거나 손으로 미는 중이면 null.
<<<<<<< HEAD
  // listed = 지금 여정에 정차지가 있는가. beside = 여정 목록의 자리가 지도 옆인가(listBeside).
  // fit = 장소 응답의 맞춤 { run, id: 요청한 대상, place: 고른 장소의 id 또는 null }. 인물이든 투어든 이것이 있으면 카메라는 장소 응답의 것이다.
  // framed = 보이는 지도에서 마지막으로 맞춘 fit { id, place, listed }. 대상(id)이 바뀌면 null. 다시 맞출지는 frame이 이것과 견줘 정한다.
  // tour = 아직 하지 않은 투어 전체 맞춤(함수). 보이는 지도에서 무엇이든 맞추면 null.
  const framingRef = useRef({ stop: null, goal: null, fit: null, tour: null, framed: null, listed: false, beside: false })
=======
  // places·tour = 숨은 동안 미룬 전체 맞춤(fitWhenVisible). 투어의 연표에서 사건을 눌렀다 닫아도 투어의 것이 남게 칸을 나눈다.
  const framingRef = useRef({ stop: null, goal: null, places: null, tour: null })
>>>>>>> refs/pipeline/main
  const [mapLoaded, setMapLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [noLocation, setNoLocation] = useState(false) // 선택 노드의 /places가 빈 배열일 때 안내
  // 비유·기적 색인 레이어(task#249) — 인물/투어 선택과 무관하게 1회 fetch, 토글로 켜고 종류로 거른다.
  const [pmItems, setPmItems] = useState([])
  const [pmVisible, setPmVisible] = useState(false)
  const [pmFilter, setPmFilter] = useState('all')

  useEffect(() => {
    apiGet('/parables-miracles')
      .then(setPmItems)
      .catch(e => { console.warn('[MapView] 비유·기적 로드 실패', e); setPmItems([]) })
  }, [])

  useEffect(() => {
    const map = new maplibregl.Map({
      container: mapContainer.current,
      center: [35.22, 31.78],
      zoom: 5,
      // 폰 GPU 메모리 절약 — 투어 자동재생 13번째(애니 7연속)에서 장면 iframe이 검게만 나온 사례(2026-12-07, 새로고침하면 정상).
      // 픽셀 배율 3배 폰의 지도 캔버스를 2배로 묶고(캔버스 메모리 9→4), 지나온 지역 타일을 GPU에 쌓아 두는 수를 묶는다.
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      maxTileCacheSize: 50,
      trackResize: false, // 지도 크기는 아래의 sizes가 맞춘다
      style: {
        version: 8,
        glyphs: 'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
        sources: {
          esri: {
            // NatGeo 현대 지도 유지 — 무라벨 지형(World_Terrain_Base)으로 바꿨다가 실사용 피드백으로 원복:
            // 현대 지도와 대비해 보는 것이 성경 지리 이해에 더 낫다(ADR-0013 지도 조항 개정판 참조)
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
          },
        },
        layers: [{ id: 'esri-layer', type: 'raster', source: 'esri' }],
      },
    })

    // 목표는 여기서만 적고 지운다. 끊긴 움직임도 moveend를 내므로, 이어 가려면 새로 움직이기 전에 읽는다.
    map.on('movestart', (e) => { framingRef.current.goal = e.goal ?? null })
    map.on('moveend', () => { framingRef.current.goal = null })

    // 지도 크기를 맞추면 손으로 미는 중인 것이 끊긴다. 미는 중에 바뀐 크기는 손을 뗀 뒤에 맞춘다.
    // dragend는 지도가 그리는 도중에 올 수 있어 거기서 바로 맞추지 않는다. 다시 observe하면 그리기가 끝난 뒤 한 번 불린다.
    const container = map.getContainer()
    let dragging = false, late = false
    const sizes = new ResizeObserver(() => {
      late = dragging
      if (!late) { map.resize(); map.redraw() }
    })
    sizes.observe(container)
    map.on('dragstart', () => { dragging = true })
    map.on('dragend', () => {
      dragging = false
      if (late) { sizes.unobserve(container); sizes.observe(container) }
    })

    const ring = createRingController(map, { expandedPlaceRef, setError })
    expandPlaceRef.current = ring.expandPlace

    // load는 바탕 타일을 다 받아야 오므로, 타일 서버가 느리거나 오류면 표시까지 막힌다 — 타일과 무관한 style.load를 쓴다.
    // WebGL이 끊겼다 살아나면 다시 오므로 once. 콜백으로 넘기면 안에서 난 오류를 maplibre가 삼켜 promise로 받는다.
    map.once('style.load').then(() => {
      setupMapSources(map)
      registerEventHandlers(map, { ...ring, onSelectNode, popupRef, expandedPlaceRef, onJourneyStopClick: onStopSelect, onOpenPlace: (id) => onOpenPlaceRef.current?.(id) })
      // 컨테이너 실효 크기로 캔버스 동기화 — 모바일 최초 진입 시 캔버스가 미확정 크기로 생성돼
      // fitBounds가 세계축소로 클램프되던 문제 방지(task#251). setMapLoaded 전에 호출해 프레이밍 effect보다 선행.
      map.resize()
      mapRef.current = map
      setMapLoaded(true)
    })

    return () => {
      ring.destroy()
      if (popupRef.current) { popupRef.current.remove(); popupRef.current = null }
      expandPlaceRef.current = null
      expandedPlaceRef.current = null
<<<<<<< HEAD
      framingRef.current = { ...framingRef.current, stop: null, goal: null, fit: null, tour: null, framed: null } // listed와 beside는 지도가 아니라 여정 목록의 것이라 남긴다
=======
      framingRef.current = { stop: null, goal: null, places: null, tour: null }
>>>>>>> refs/pipeline/main
      mapRef.current = null
      setMapLoaded(false)
      sizes.disconnect()
      map.remove()
    }
  }, [onSelectNode, onStopSelect])

  // 폰을 돌리거나 재생을 켜고 끄면 여정 목록의 자리(왼쪽·아래·없음)와 덮는 높이가 바뀐다. 이동은 시작할 때의 지도 크기로
  // 가운데를 정하고 전체 맞춤은 padding을 읽으므로, 카메라를 옮기는 아래 effect들보다 먼저 새 크기와 덮인 높이를 알린다.
  // shortPhone은 재생 중에 돌린 것을 알려 준다(재생 중에는 세우든 눕히든 listBeside가 false다).
  // listShown은 여정이 늦게 와 목록이 뒤늦게 나타난 것을 알려 준다 — 지도는 여정보다 먼저 준비될 수 있다.
  // 창 높이만 바뀌면(주소창이 접히는 등) 목록의 자리는 그대로이고 덮는 높이만 바뀐다. 지도가 따라 튀지 않게 멈춘 뒤 한 번만
  // 알린다. 목표로 가는 중이면 기다리지 않는다 — 옛 높이를 기준으로 멈춘다. 손으로 미는 중이면 끊지 않고 뗄 때를 기다린다.
  const isPlayback = playbackIdx != null
  const listed = journeyStops?.length > 0
  const listShown = listBeside && listed
  useEffect(() => {
    if (!mapLoaded) return
    const map = mapRef.current
    if (!map) return
    map.resize()
    setCover(map, framingRef.current, isPlayback)

    let timer = null
    const followHeight = () => {
      clearTimeout(timer)
      if (framingRef.current.goal) setCover(map, framingRef.current, isPlayback)
      else timer = setTimeout(settle, 200)
    }
    const settle = () => {
      if (!framingRef.current.goal && map.isMoving()) timer = setTimeout(settle, 200)
      else setCover(map, framingRef.current, isPlayback)
    }
    window.addEventListener('resize', followHeight)
    return () => {
      window.removeEventListener('resize', followHeight)
      clearTimeout(timer)
    }
  }, [mapLoaded, isPlayback, listBeside, listShown, shortPhone])

  // 지도가 보이게 되면 크기를 맞추고, 숨은 동안 미룬 전체 맞춤을 한다. 투어 개요의 재생 단추는 탭 열기와 재생을 한 번에
  // 하므로, 뒤의 정차지 effect가 맞춘 배율을 이어받게 카메라를 옮기는 effect들보다 먼저 한다.
  // 숨게 되면 가던 목표까지 바로 보낸다. 움직이는 도중에 지도가 작아지면 가운데가 어긋난 채 멈춘다.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const framing = framingRef.current
    if (!isVisible) {
      if (framing.goal) map.jumpTo(framing.goal)
      return
    }
    map.resize()
    const fit = framing.places ?? framing.tour
    framing.places = framing.tour = null
    fit?.(0)
  }, [isVisible, mapLoaded])

  // 인물이 바뀌면 앞 인물에서 고른 정차지는 잊는다. 새 여정은 장소보다 늦게 올 수 있어 정차지 effect를 기다리지 않는다.
  useEffect(() => { framingRef.current.stop = null }, [personId])

  useEffect(() => {
    if (!mapLoaded) return
    const map = mapRef.current
    if (!map) return

<<<<<<< HEAD
    // 이 요청보다 먼저 고른 정차지는 응답의 전체 맞춤을 막지 않는다. 뒤에 고른 것만 정차지 effect가 다시 적는다.
    framingRef.current.stop = null
    framingRef.current.fit = null
=======
    // 이 요청보다 먼저 고른 정차지는 응답의 전체 맞춤을 막지 않는다(정차지 effect는 옮길 때마다 새 객체를 적는다).
    // 숨은 동안 인물의 장소를 다시 받은 것은 다르다. 연표에서 사건을 열고 닫았을 뿐이라 고른 정차지가 그대로 가운데다.
    // stop은 정차지 effect의 것이므로 여기서 지우지 않는다 — 미룬 투어 맞춤도 나중에 그것을 읽는다.
    const before = framingRef.current.stop
    const askedHidden = isHidden(map)
>>>>>>> refs/pipeline/main

    // personId가 있으면 인물 기준 장소 fetch(장소 클릭으로 selectedNode가 바뀌어도 맵 장소 유지).
    // personId 없으면 selectedNode 기준 기존 거동.
    const fetchId = personId ?? selectedNode
    if (framingRef.current.framed?.id !== fetchId) framingRef.current.framed = null
    const askedHidden = !map.getContainer().clientWidth // 숨어서 시작한 요청은 응답이 보인 뒤에 와도 견줘서 정한다

    if (!fetchId) {
      if (popupRef.current) { popupRef.current.remove(); popupRef.current = null }
      map.getSource('places-source').setData(EMPTY_GEOJSON)
      return
    }

    const ctrl = new AbortController()
    let moveEndHandler = null
    let autoExpandTimer = null
    const cancelExpand = () => {
      if (moveEndHandler) { map.off('moveend', moveEndHandler); moveEndHandler = null }
      if (autoExpandTimer) { clearTimeout(autoExpandTimer); autoExpandTimer = null }
    }

    apiGet(`/node/${fetchId}/places`, { signal: ctrl.signal })
      .then(({ places }) => {
        if (mapRef.current !== map) return
        setError(false)
        // personId로 탐험 중이면 noLocation 안내 생략(맵 장소는 인물 기준으로 항상 있음)
        setNoLocation(!personId && places.length === 0) // async 콜백 — v7 OK
        map.getSource('places-source').setData(placesToGeoJSON(places))

        if (places.length === 0) return

        const bounds = places.reduce(
          (b, p) => b.extend([p.lng, p.lat]),
          new maplibregl.LngLatBounds([places[0].lng, places[0].lat], [places[0].lng, places[0].lat])
        )

        const keepStop = personId && (askedHidden || isHidden(map))

        // 선택한 장소(isPrimary)의 사건 링을 펼친다.
        // 마커 클릭 경로는 클릭 핸들러에서 이미 "현재 줌"으로 링을 펼쳐 둔다(expandedPlace 선점).
        // 그 경우 여기서 카메라를 건드리지 않는다 → 클릭 시 줌이 튀지 않고 링이 그 자리에서 보인다.
        // 링 반경 R은 표시 줌에서 80px(고정 화면 반경)이라, 장소 점만 보이면 링도 자동으로 보인다.
        // 아직 안 펼친 primary(=검색·사이드패널 선택)만 적당한 줌으로 가져온 뒤 "정착된 줌"에서
        // 펼친다(R을 정착 줌에서 계산해야 화면 밖으로 안 날아간다 — task 15에서 어긋났던 지점).
        // 인물/집단 선택은 isPrimary가 없으므로 전체 장소만 한눈에 보여준다(기존 거동).
<<<<<<< HEAD
        // personId 탐험 중: selectedNode가 Place면 그 장소를 primary로 강조, 아니면 isPrimary 폴백
        const primary = personId
          ? (places.find((p) => p.id === selectedNode) || places.find((p) => p.isPrimary))
          : places.find((p) => p.isPrimary)

        // 여정이 늦게 오거나 숨은 지도가 나타나면 다시 불린다(again). 그사이 폰을 돌릴 수 있어 화면 크기는 맞출 때마다 읽는다.
        const run = (again = false) => {
          map.resize() // 막 나타난 지도는 아직 숨어 있던 때의 크기(400×300)로 알고 있다
          const { innerWidth, innerHeight } = window
          const isMobile = innerWidth <= MOBILE_BREAKPOINT
          const sheet = Math.round(innerHeight * (SHEET_VH / 100))
          if (!primary) {
            // 인물/집단 — 전체 장소를 한눈에. 모바일은 하단 시트/상단 네비만큼 패딩. 낮은 화면은 목록이 왼쪽이라 데스크톱과 같다.
            const padding = isMobile && !isShortScreen(innerWidth, innerHeight)
              ? { top: 70, bottom: sheet + 20, left: 40, right: 40 }
              : 80
            // outlier(원거리 장소)는 프레이밍에서 제외 — 근접 무리가 뭉치지 않게(마커는 그대로 렌더).
            fitAll(map, framingRef.current, coreBounds(places) || bounds, { padding: clampPadding(map, padding), maxZoom: 10, duration: 600 })
            return
          }
          // 검색·사이드패널 선택 — 화면 밖일 수 있으니 적당한 줌으로 가져온 뒤 정착 후 펼침.
          // 링(반경 ~80px)+라벨(오른쪽으로 뻗음) 여유 패딩 + 단일 장소 과도 확대 방지(maxZoom 7).
          const padding = isMobile
            ? { top: 100, bottom: sheet + 120, left: 90, right: 120 }
            : 140
          const expand = () => {
            cancelExpand()
            // 다시 맞춘 때는 배율이 달라졌으므로 이미 펼친 링도 새로 펼친다.
            if (mapRef.current === map && (again || expandedPlaceRef.current?.id !== primary.id)) {
              expandPlaceRef.current?.(primary.id, primary.lng, primary.lat)
            }
          }
          cancelExpand()
          fitTo(map, bounds, { padding: clampPadding(map, padding), maxZoom: 7, duration: 600 })
          // 끊긴 앞 움직임도 moveend를 내므로 새로 움직이기 시작한 뒤에 건다. 모션 줄임이면 이미 닿아 moveend가 더 없다.
          // 폴백 타이머(700ms)와 둘 중 먼저 온 것만 쓴다(공유 source 동시 setData 충돌 회피 — radial-ring 회고).
          if (!map.isMoving()) { expand(); return }
          moveEndHandler = expand
          map.once('moveend', moveEndHandler)
          autoExpandTimer = setTimeout(expand, 700)
        }
        // primary가 이미 펼쳐져 있으면(마커 클릭으로 현재 줌에서 펼친 경우) 지금은 카메라를 건드리지 않는다.
        const expanded = primary && expandedPlaceRef.current?.id === primary.id
        const framing = framingRef.current
        framing.fit = { run, id: fetchId, place: expanded ? null : primary?.id ?? null }
        if (expanded) framing.framed = { id: fetchId, place: null, listed: framing.listed }
        else frame(map, framing, { always: !askedHidden })
=======
        const fit = (duration) => {
          const isMobile = window.innerWidth <= MOBILE_BREAKPOINT
          const sheet = Math.round(window.innerHeight * (SHEET_VH / 100))
          // personId 탐험 중: selectedNode가 Place면 그 장소를 primary로 강조, 아니면 isPrimary 폴백
          const primary = personId
            ? (places.find((p) => p.id === selectedNode) || places.find((p) => p.isPrimary))
            : places.find((p) => p.isPrimary)

          if (primary && expandedPlaceRef.current?.id !== primary.id) {
            // 검색·사이드패널 선택 — 화면 밖일 수 있으니 적당한 줌으로 가져온 뒤 정착 후 펼침.
            // moveend는 카메라가 안 움직이면 미발화하므로 폴백 타이머(700ms)로 보장, fired로 단발.
            // (공유 source 동시 setData 충돌 회피 — radial-ring 회고)
            let fired = false
            const runExpand = () => {
              if (fired) return
              fired = true
              if (autoExpandTimer) { clearTimeout(autoExpandTimer); autoExpandTimer = null }
              if (moveEndHandler) { map.off('moveend', moveEndHandler); moveEndHandler = null }
              if (mapRef.current === map && expandedPlaceRef.current?.id !== primary.id) {
                expandPlaceRef.current?.(primary.id, primary.lng, primary.lat)
              }
            }
            moveEndHandler = runExpand
            map.once('moveend', moveEndHandler)
            autoExpandTimer = setTimeout(runExpand, 700)
            // 링(반경 ~80px)+라벨(오른쪽으로 뻗음) 여유 패딩 + 단일 장소 과도 확대 방지(maxZoom 7).
            const padding = isMobile
              ? { top: 100, bottom: sheet + 120, left: 90, right: 120 }
              : 140
            fitTo(map, bounds, { padding: clampPadding(map, padding), maxZoom: 7, duration })
          } else if (!primary) {
            // 인물/집단 — 전체 장소를 한눈에. 모바일은 하단 시트/상단 네비만큼 패딩. 낮은 화면은 목록이 왼쪽이라 데스크톱과 같다.
            const padding = isMobile && !isShortScreen(window.innerWidth, window.innerHeight)
              ? { top: 70, bottom: sheet + 20, left: 40, right: 40 }
              : 80
            // outlier(원거리 장소)는 프레이밍에서 제외 — 근접 무리가 뭉치지 않게(마커는 그대로 렌더).
            const { stop } = framingRef.current
            fitAll(map, keepStop || stop !== before ? stop : null, coreBounds(places) || bounds, { padding: clampPadding(map, padding), maxZoom: 10, duration })
          }
          // primary가 이미 펼쳐져 있으면(마커 클릭으로 현재 줌에서 펼친 경우) 카메라를 건드리지 않는다.
        }
        fitWhenVisible(map, framingRef.current, 'places', fit)
>>>>>>> refs/pipeline/main
      })
      .catch((e) => {
        if (e?.name !== 'AbortError' && mapRef.current === map) { setError(true); setNoLocation(false) }
      })

    return () => {
      ctrl.abort()
<<<<<<< HEAD
      cancelExpand()
=======
      framingRef.current.places = null
      if (moveEndHandler) map.off('moveend', moveEndHandler)
      if (autoExpandTimer) clearTimeout(autoExpandTimer)
>>>>>>> refs/pipeline/main
    }
  }, [personId, selectedNode, mapLoaded])

  // 앞 여정에서 고른 정차지는 새 여정의 맞춤을 막지 않는다. 지금 고른 것은 뒤의 정차지 effect가 다시 적는다.
  useEffect(() => { framingRef.current.stop = null }, [journeyStops])

  // 다시 맞추는 effect — 여정 목록이 나타나거나 없어졌을 때와 지도가 보이게 됐을 때 frame에 다시 묻는다.
  useEffect(() => {
    const framing = framingRef.current
    framing.listed = listed
    framing.beside = listBeside
    if (isVisible && mapRef.current) frame(mapRef.current, framing, { again: true })
  }, [listed, listBeside, isVisible])

  // 여정선 + 정차지 배지 업데이트 (stops prop 변경 시)
  useEffect(() => {
    if (!mapLoaded) return
    const map = mapRef.current
    if (!map) return
    const stops = journeyStops ?? []
    map.getSource('journey-line-source').setData(buildJourneyLineGeoJSON(stops))
    map.getSource('journey-stops-source').setData(buildJourneyStopsGeoJSON(stops))
    map.getSource('journey-active-source').setData(EMPTY_GEOJSON) // 새 인물 선택 시 강조 초기화

<<<<<<< HEAD
    // 투어는 정차지 전체에 맞춘다 — 고른 장소의 응답이 뒤에 오면 places effect가 그 장소로 옮긴다.
    // 「개요」부터 열면 지도가 숨어 있어 나중에 불린다. 그사이 창이 바뀔 수 있어 화면 크기는 맞출 때 읽는다.
    const coord = personId ? [] : stops.filter((s) => s.lng != null && s.lat != null)
    framingRef.current.tour = coord.length === 0 ? null : () => {
      map.resize() // 막 나타난 지도는 아직 숨어 있던 때의 크기(400×300)로 알고 있다
      const bounds = coord.reduce(
        (b, s) => b.extend([s.lng, s.lat]),
        new maplibregl.LngLatBounds([coord[0].lng, coord[0].lat], [coord[0].lng, coord[0].lat]),
      )
      const sheet = journeySheetHeight(window.innerWidth, window.innerHeight)
      const padding = sheet ? { top: 70, bottom: sheet + 20, left: 40, right: 40 } : 80
      fitAll(map, framingRef.current, bounds, { padding: clampPadding(map, padding), maxZoom: 10, duration: 600 })
    }
    frame(map, framingRef.current, { again: true })
=======
    // 투어 모드(personId 없음)는 places fetch가 프레이밍을 안 하므로 여기서 정차지에 맞춘다.
    // (인물 모드는 personId 기반 places effect가 fitBounds → 중복 방지 위해 제외.)
    if (!personId) {
      const coord = stops.filter((s) => s.lng != null && s.lat != null)
      if (coord.length > 0) {
        const bounds = coord.reduce(
          (b, s) => b.extend([s.lng, s.lat]),
          new maplibregl.LngLatBounds([coord[0].lng, coord[0].lat], [coord[0].lng, coord[0].lat]),
        )
        framingRef.current.stop = null // 앞 여정에서 고른 것 — 지금 고른 것은 뒤의 정차지 effect가 옮긴다
        fitWhenVisible(map, framingRef.current, 'tour', (duration) => {
          const sheet = journeySheetHeight(window.innerWidth, window.innerHeight)
          const padding = sheet ? { top: 70, bottom: sheet + 20, left: 40, right: 40 } : 80
          fitAll(map, framingRef.current.stop, bounds, { padding: clampPadding(map, padding), maxZoom: 10, duration })
        })
      }
    }
    return () => { framingRef.current.tour = null }
>>>>>>> refs/pipeline/main
  }, [journeyStops, mapLoaded, personId])

  // 재생 점진 경로선(task#223) — 현재 정차지까지의 좌표만 그려 진행에 따라 선이 자라난다.
  // playbackIdx null(재생 종료·이탈) 시 전체 선 복원. 무좌표 정차지는 slice에 포함돼도 필터돼 선 유지.
  useEffect(() => {
    if (!mapLoaded) return
    const map = mapRef.current
    if (!map) return
    const stops = journeyStops ?? []
    const lineStops = playbackIdx != null ? stops.slice(0, playbackIdx + 1) : stops
    map.getSource('journey-line-source').setData(buildJourneyLineGeoJSON(lineStops))
  }, [playbackIdx, mapLoaded, journeyStops])

  // 활성 정차지 강조 + 카메라 이동 (activeStopIdx prop 변경 시, 재생을 켜고 끌 때, 여정 목록의 자리가 바뀔 때)
  useEffect(() => {
    if (!mapLoaded) return
    const map = mapRef.current
    if (!map) return
    const framing = framingRef.current
    framing.stop = null
    if (activeStopIdx == null || !journeyStops) {
      map.getSource('journey-active-source').setData(EMPTY_GEOJSON)
      return
    }
    // 장소 단위 그룹(좌표 중복 합침) — activeStopIdx는 이 그룹 기준 인덱스(JourneyList와 동일).
    // seqLabel은 그 장소 사건번호 범위(예 "6-8")로 지도 배지와 일치.
    const groups = journeyStopGroups(journeyStops)
    const g = groups[activeStopIdx]
    if (!g) {
      map.getSource('journey-active-source').setData(EMPTY_GEOJSON)
      return
    }
    map.getSource('journey-active-source').setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [g.lng, g.lat] }, properties: { seqLabel: g.seqLabel } }],
    })
    // 창 높이가 막 바뀌어 위의 effect가 아직 기다리는 중이면 여기서 먼저 알린다
    setCover(map, framing, isPlayback)
    // prefers-reduced-motion: 카메라 즉시 점프(ADR-0024 — 재생·수동 이동 공통)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    framing.stop = { center: [g.lng, g.lat], duration: reduceMotion ? 0 : 400 }
    // 아직 닿지 않은 맞춤이 있으면 그 배율을 이어받는다. 숨어 있으면 바로 옮긴다 — 전체 맞춤과 달리 지도 크기가 필요 없고,
    // 움직이는 도중에 보이게 되면 크기가 바뀌어 가운데가 어긋난다.
    moveTo(map, { ...framing.stop, zoom: framing.goal?.zoom ?? map.getZoom(), ...(isHidden(map) && { duration: 0 }) })
  }, [activeStopIdx, mapLoaded, journeyStops, isPlayback, listBeside])

  // 비유·기적 소스 데이터(task#249) — 인물/투어 선택과 무관하게 fetch 결과가 오면 1회 반영.
  useEffect(() => {
    if (!mapLoaded) return
    mapRef.current?.getSource('pm-source').setData(buildParablesMiraclesGeoJSON(pmItems))
  }, [pmItems, mapLoaded])

  // 비유·기적 표시 토글·종류 필터 — 레이어 visibility + circle filter만 갱신(소스 재계산 없음).
  useEffect(() => {
    if (!mapLoaded) return
    const map = mapRef.current
    if (!map) return
    // pmEnabled(신약 era 게이트, task#256) 포함 — 토글 켠 채 비신약 인물로 전환해도 레이어가 잔류하지 않는다.
    map.setLayoutProperty('pm-circle', 'visibility', pmEnabled && pmVisible ? 'visible' : 'none')
    map.setFilter('pm-circle', pmFilter === 'all' ? null : ['==', ['get', 'type'], pmFilter])
  }, [pmEnabled, pmVisible, pmFilter, mapLoaded])

  // 위치 없는 비유·기적 건수(task#251) — placeId·직접 좌표 둘 다 없어 지도에 못 얹는 항목.
  // 연표(TimelineView)는 전건을 노출하므로 지도↔연표 커버리지 간극을 이 수치로 명시화한다.
  const pmNoLocCount = pmItems.filter((it) => it.lng == null || it.lat == null).length

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />
      {error && selectedNode && (
        <div style={{
          position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', // 플로팅 nav(48px) 아래
          background: 'rgba(220,53,69,0.95)', color: 'white',
          padding: '8px 16px', borderRadius: 8, fontSize: 13, zIndex: 10,
          boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
        }}>
          장소를 불러오지 못했습니다
        </div>
      )}
      {noLocation && selectedNode && (
        <div style={{
          position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', // 플로팅 nav(48px) 아래
          background: 'rgba(30,32,64,0.92)', color: 'white',
          padding: '8px 16px', borderRadius: 8, fontSize: 13, zIndex: 10,
          maxWidth: '82%', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
        }}>
          이 항목은 지도에 표시할 위치 정보가 없습니다 — 그래프·타임라인에서 살펴보세요
        </div>
      )}
      {/* 비유·기적 색인 토글(task#249) — 신약 era 컨텍스트에서만 노출(task#256). 켜면 종류 필터 칩 노출. */}
      {pmEnabled && pmItems.length > 0 && (
        // 우측 상단은 selectedNode 시트(SidePanel, zIndex:10)가 데스크톱에서 덮으므로 좌측 상단에 배치.
        <div style={{ position: 'absolute', top: 12, left: 12, zIndex: 4, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <button className="pressable" onClick={() => setPmVisible(v => !v)} style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 999,
            background: pmVisible ? PM_TYPE_COLOR.parable : 'var(--bg-1)', color: pmVisible ? '#fff' : 'var(--ink)',
            border: '1px solid var(--line)', cursor: 'pointer', fontSize: 12, fontWeight: 600, font: 'inherit',
            boxShadow: 'var(--shadow-1)',
          }}>✨ 비유·기적</button>
          {/* 눕힌 폰은 지도가 좁고 낮아 세로로 쌓으면 한가운데의 고른 장소를 덮는다 — 종류 단추와 안내를 둘째 줄에 나란히 둔다. */}
          <div style={{ display: shortPhone ? 'flex' : 'contents', alignItems: 'flex-start', gap: 6 }}>
            {pmVisible && (
              <div style={{ display: 'flex', flexShrink: 0, gap: 4, background: 'var(--bg-1)', border: '1px solid var(--line)', borderRadius: 999, padding: 4, boxShadow: 'var(--shadow-1)' }}>
                {PM_FILTERS.map(([key, label]) => (
                  <button key={key} onClick={() => setPmFilter(key)} style={{
                    padding: '4px 10px', borderRadius: 999, border: 'none', cursor: 'pointer', font: 'inherit', fontSize: 11.5,
                    background: pmFilter === key ? 'var(--ink)' : 'transparent',
                    color: pmFilter === key ? 'var(--bg-1)' : 'var(--ink-dim)',
                    fontWeight: pmFilter === key ? 700 : 500,
                  }}>{label}</button>
                ))}
              </div>
            )}
            {/* 지도↔연표 커버리지 간극 명시화(task#251) — 장소 없는 "가르침" 비유는 지도에 못 얹으므로 연표로 안내. */}
            {pmVisible && pmNoLocCount > 0 && (
              <div style={{
                maxWidth: shortPhone ? 130 : 220, fontSize: 11, lineHeight: 1.4, color: 'var(--ink-dim)',
                background: 'var(--bg-1)', border: '1px solid var(--line)', borderRadius: 8,
                padding: '6px 10px', boxShadow: 'var(--shadow-1)',
              }}>
                위치 없는 비유 {pmNoLocCount}건은 연표에서 확인
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
