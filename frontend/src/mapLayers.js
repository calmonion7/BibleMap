import maplibregl from 'maplibre-gl'
import { MOBILE_BREAKPOINT } from './constants'
import { popupPan, isShortScreen, journeySheetHeight } from './mapGeo'
import { PM_TYPE_COLOR } from './theme'

export const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] }

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

// 장소 페이지 진입(task#270) — id 없는 피처는 링크를 달지 않는다. 장소·비유·기적 팝업이 함께 쓴다.
function placeLinkHTML(placeId) {
  return placeId
    ? `<button data-open-place="${escapeHtml(placeId)}" style="
        margin-top:8px;padding:5px 10px;border:1px solid #c9a227;border-radius:6px;
        background:#fff;color:#8a6d1f;font-size:11px;cursor:pointer;font-family:inherit;
      ">이 장소 보기 →</button>`
    : ''
}

function placePopupHTML(label, isPrimary, placeId) {
  const typeLabel = isPrimary ? '📍 선택된 장소' : '📍 관련 장소'
  return `
    <div style="
      font-family: system-ui, -apple-system, sans-serif;
      padding: 4px 2px;
    ">
      <div style="
        font-size: 15px;
        font-weight: 700;
        color: #1a1a2e;
        margin-bottom: 4px;
      ">${escapeHtml(label)}</div>
      <div style="
        font-size: 11px;
        color: #7c8db0;
        letter-spacing: 0.3px;
      ">${typeLabel}</div>
      ${placeLinkHTML(placeId)}
    </div>
  `
}

// 비유·기적 팝업(task#249) — placePopupHTML과 동형. type별 뱃지색은 PM_TYPE_COLOR(theme.js) 공유.
function parableMiraclePopupHTML({ type, name, placeName, placeId, note, verseText }) {
  const typeLabel = type === 'miracle' ? '✨ 기적' : '📜 비유'
  const color = PM_TYPE_COLOR[type] || PM_TYPE_COLOR.parable
  const quote = verseText && verseText.length > 140 ? verseText.slice(0, 140) + '…' : verseText
  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; padding: 4px 2px; max-width: 220px;">
      <div style="font-size: 11px; font-weight: 700; color: ${color}; margin-bottom: 3px;">${typeLabel}</div>
      <div style="font-size: 14px; font-weight: 700; color: #1a1a2e; margin-bottom: 4px;">${escapeHtml(name)}</div>
      ${placeName ? `<div style="font-size: 11px; color: #7c8db0; margin-bottom: 6px;">📍 ${escapeHtml(placeName)}</div>` : ''}
      ${placeId ? `<div style="margin-bottom: 8px;">${placeLinkHTML(placeId)}</div>` : ''}
      <div data-pm-body style="overflow-y: auto;">
        ${note ? `<div style="font-size: 12px; color: #333; line-height: 1.5; margin-bottom: 6px;">${escapeHtml(note)}</div>` : ''}
        ${quote ? `<div style="font-size: 11.5px; color: #555; line-height: 1.5; font-style: italic; border-left: 2px solid ${color}; padding-left: 6px;">${escapeHtml(quote)}</div>` : ''}
      </div>
    </div>
  `
}

const PM_POPUP_OFFSET = 12 // px — 비유·기적 표시와 팝업 사이 틈

// 폰: 팝업을 지도의 가시영역 안에 맞춘다. 세운 폰은 하단 여정 시트(JOURNEY_SHEET_VH dvh)가 덮은 만큼을 뺀다.
// 팝업이 그보다 길면 설명·구절만 줄여 안에서 밀게 하고(이름·닫기는 늘 보이게), 그다음 지도를 옮긴다.
function fitPopupAboveSheet(map, popup) {
  const EDGE = 8 // px — 가시영역 끝과의 여백
  const MIN_BODY = 40 // px — 화면이 아주 낮아 자리가 모자라도 글 두 줄은 남긴다
  const { clientWidth, clientHeight } = map.getContainer()
  const area = {
    left: EDGE, top: EDGE, right: clientWidth - EDGE,
    bottom: clientHeight - journeySheetHeight(window.innerWidth, window.innerHeight) - EDGE,
  }
  const el = popup.getElement()
  const body = el.querySelector('[data-pm-body]')
  const over = el.offsetHeight + PM_POPUP_OFFSET - (area.bottom - area.top)
  if (over > 0) body.style.maxHeight = `${Math.max(MIN_BODY, body.offsetHeight - over)}px`
  const size = { width: el.offsetWidth, height: el.offsetHeight + PM_POPUP_OFFSET }
  const [x, y] = popupPan(map.project(popup.getLngLat()), size, area)
  if (!x && !y) return
  // prefers-reduced-motion: 즉시 점프(ADR-0024 — MapView 정차지 이동과 동일)
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  map.panBy([x, y], { duration: reduceMotion ? 0 : 400 })
}

// 팝업 안 "이 장소 보기" 버튼 배선 — 팝업은 HTML 문자열이라 렌더 뒤 요소에 직접 리스너를 건다.
function wirePlaceLink(popup, onOpenPlace) {
  if (!onOpenPlace) return
  const el = popup.getElement()?.querySelector('[data-open-place]')
  if (el) el.addEventListener('click', () => onOpenPlace(el.getAttribute('data-open-place')))
}

export function registerEventHandlers(map, { collapseRing, collapseSpider, expandPlace, spiderifyPlaces, onSelectNode, onTapPlace, popupRef, expandedPlaceRef, onJourneyStopClick, onOpenPlace }) {
  // 비유·기적은 맨 위에 그려진다 — 겹친 곳을 누르면 그 팝업만 열리고 아래 표시는 반응하지 않는다.
  // 한 클릭의 처리들은 이벤트 객체를 함께 쓴다. 여기서 지도가 바로 옮겨질 수 있어(reduced-motion)
  // 뒤의 처리가 누른 점을 다시 조회하면 못 찾는다 — 그래서 맨 먼저 등록하고 이벤트에 표시한다.
  const hitsPm = (e) => e.defaultPrevented

  map.on('click', 'pm-circle', (e) => {
    e.preventDefault()
    collapseRing()
    collapseSpider()
    const coords = e.features[0].geometry.coordinates.slice()
    if (popupRef.current) popupRef.current.remove()
    const fit = window.innerWidth <= MOBILE_BREAKPOINT || isShortScreen(window.innerWidth, window.innerHeight)
    const popup = new maplibregl.Popup({ closeButton: true, closeOnClick: false, maxWidth: '240px', offset: PM_POPUP_OFFSET, ...(fit ? { anchor: 'bottom' } : {}) })
      .setLngLat(coords)
      .setHTML(parableMiraclePopupHTML(e.features[0].properties))
      .addTo(map)
    popupRef.current = popup
    wirePlaceLink(popup, onOpenPlace)
    if (fit) fitPopupAboveSheet(map, popup)
  })

  map.on('mouseenter', 'pm-circle', () => { map.getCanvas().style.cursor = 'pointer' })
  map.on('mouseleave', 'pm-circle', () => { map.getCanvas().style.cursor = '' })

  map.on('click', 'places-circle', (e) => {
    if (hitsPm(e)) return
    const overlapping = map.queryRenderedFeatures(e.point, { layers: ['places-circle'] })
    if (overlapping.length > 1) {
      spiderifyPlaces(overlapping, e.lngLat)
      return
    }

    collapseSpider()
    const { id, label, isPrimary } = e.features[0].properties
    const coords = e.features[0].geometry.coordinates.slice()

    if (expandedPlaceRef.current?.id === id) {
      collapseRing()
      e.folded = id // 접기만 한다. 장소를 고르는 것은 같은 클릭의 여정 번호 처리다(번호가 없는 장소는 접히기만 한다)
      return
    }

    expandPlace(id, coords[0], coords[1])

    if (popupRef.current) popupRef.current.remove()
    const popup = new maplibregl.Popup({
      closeButton: true,
      closeOnClick: false,
      maxWidth: '220px',
      offset: 14,
    })
      .setLngLat(coords)
      .setHTML(placePopupHTML(label, isPrimary, id))
      .addTo(map)
    popupRef.current = popup
    wirePlaceLink(popup, onOpenPlace)
    if (id) onTapPlace(id)
  })

  map.on('mouseenter', 'places-circle', () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', 'places-circle', () => {
    map.getCanvas().style.cursor = ''
  })

  map.on('click', 'place-spider-circle', (e) => {
    if (hitsPm(e)) return
    const { id, label, isPrimary, originalLng, originalLat } = e.features[0].properties
    collapseSpider()
    expandPlace(id, originalLng, originalLat)
    if (popupRef.current) popupRef.current.remove()
    const popup = new maplibregl.Popup({
      closeButton: true,
      closeOnClick: false,
      maxWidth: '220px',
      offset: 14,
    })
      .setLngLat([originalLng, originalLat])
      .setHTML(placePopupHTML(label, isPrimary, id))
      .addTo(map)
    popupRef.current = popup
    wirePlaceLink(popup, onOpenPlace)
    if (id) onTapPlace(id)
  })

  map.on('mouseenter', 'place-spider-circle', () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', 'place-spider-circle', () => {
    map.getCanvas().style.cursor = ''
  })

  map.on('click', 'places-cluster', async (e) => {
    if (hitsPm(e)) return
    const [feature] = e.features
    const zoom = await map.getSource('places-source').getClusterExpansionZoom(feature.properties.cluster_id)
    if (zoom == null) return
    const goal = { center: feature.geometry.coordinates, zoom, duration: 400 }
    map.easeTo(goal, { goal }) // goal은 MapView framingRef 참조
  })

  map.on('mouseenter', 'places-cluster', () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', 'places-cluster', () => {
    map.getCanvas().style.cursor = ''
  })

  map.on('click', 'event-ring-circle', (e) => {
    if (hitsPm(e)) return
    const { id } = e.features[0].properties
    if (id) onSelectNode(id)
  })

  map.on('mouseenter', 'event-ring-circle', () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', 'event-ring-circle', () => {
    map.getCanvas().style.cursor = ''
  })

  map.on('click', 'journey-stop-circle', (e) => {
    if (hitsPm(e)) return
    const { idx, placeId } = e.features[0].properties
    if (onJourneyStopClick && idx != null) onJourneyStopClick(idx) // idx는 장소 그룹 인덱스(activeStopIdx와 동일)
    // 다른 장소 핀과 동일하게 상세 시트도 연다
    if (placeId && e.folded === placeId) onTapPlace(placeId, true)
    else if (placeId) onSelectNode(placeId)
  })

  map.on('mouseenter', 'journey-stop-circle', () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', 'journey-stop-circle', () => {
    map.getCanvas().style.cursor = ''
  })

  map.on('click', (e) => {
    const placeFeatures = map.queryRenderedFeatures(e.point, { layers: ['places-circle'] })
    const eventFeatures = map.queryRenderedFeatures(e.point, { layers: ['event-ring-circle'] })
    const spiderFeatures = map.queryRenderedFeatures(e.point, { layers: ['place-spider-circle'] })
    if (!placeFeatures.length && !eventFeatures.length && !spiderFeatures.length && !hitsPm(e)) {
      collapseRing()
      collapseSpider()
      if (popupRef.current) { popupRef.current.remove(); popupRef.current = null }
    }
  })
}

export function setupMapSources(map) {
  // 여정선 레이어 — 마커 아래에 깔리도록 먼저 추가
  // lineMetrics:true 는 line-gradient(방향 그라데이션)에 필수
  map.addSource('journey-line-source', { type: 'geojson', data: EMPTY_GEOJSON, lineMetrics: true })
  map.addLayer({
    id: 'journey-line',
    type: 'line',
    source: 'journey-line-source',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-width': 3,
      'line-opacity': 0.85,
      // 금색 순례길(ADR-0013) — 어두운 금(시작) → 밝은 금(끝) 그라데이션으로 방향감 표현
      'line-gradient': [
        'interpolate', ['linear'], ['line-progress'],
        0, '#8a6d1f',
        1, '#c9a84c',
      ],
    },
  })

  // 여정선 방향 화살표 — 라인을 따라 진행 방향 표시. text-keep-upright:false로 선 방향을 그대로 따른다.
  map.addLayer({
    id: 'journey-line-arrows',
    type: 'symbol',
    source: 'journey-line-source',
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 90,
      'text-field': '▶',
      'text-font': ['Noto Sans Regular'],
      'text-size': 13,
      'text-keep-upright': false,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'text-rotation-alignment': 'map',
      'text-pitch-alignment': 'viewport',
    },
    paint: {
      'text-color': '#8a6d1f',
      'text-halo-color': 'rgba(242,236,220,0.9)',
      'text-halo-width': 1.5,
    },
  })

  // 여정 정차지 배지 — 순번 숫자 심볼
  map.addSource('journey-stops-source', { type: 'geojson', data: EMPTY_GEOJSON })
  map.addLayer({
    id: 'journey-stop-circle',
    type: 'circle',
    source: 'journey-stops-source',
    paint: {
      'circle-radius': ['case', ['any', ['get', 'isStart'], ['get', 'isEnd']], 10, 8],
      'circle-color': [
        'case',
        ['get', 'isStart'], '#c9a84c',   // 시작: 금
        ['get', 'isEnd'],   '#c9a84c',   // 끝: 금
        '#16173a',                        // 중간: 심야 네이비
      ],
      'circle-stroke-width': 2,
      'circle-stroke-color': [
        'case',
        ['get', 'isStart'], '#8a6d1f',
        ['get', 'isEnd'],   '#8a6d1f',
        '#c9a84c',
      ],
      'circle-opacity': 0.95,
    },
  })
  map.addLayer({
    id: 'journey-stop-label',
    type: 'symbol',
    source: 'journey-stops-source',
    layout: {
      'text-field': ['get', 'seqLabel'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 10,
      'text-anchor': 'center',
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': [
        'case',
        ['any', ['get', 'isStart'], ['get', 'isEnd']], '#1b1504',
        '#e9e6da',
      ],
      // 다중 순번(예 "6-8, 10")은 원을 넘쳐 지도 위로 나오므로 헤일로로 가독성 확보
      'text-halo-color': [
        'case',
        ['any', ['get', 'isStart'], ['get', 'isEnd']], 'rgba(201,168,76,0.75)',
        'rgba(14,15,34,0.85)',
      ],
      'text-halo-width': 1.2,
    },
  })

  // 활성 정차지 강조 — 반전 배지(금 채움 + 진갈색 번호, 확대)로 선택 정차지를 부각.
  map.addSource('journey-active-source', { type: 'geojson', data: EMPTY_GEOJSON })
  map.addLayer({
    id: 'journey-active-circle',
    type: 'circle',
    source: 'journey-active-source',
    paint: {
      'circle-radius': 13,
      'circle-color': '#c9a84c',
      'circle-stroke-width': 3,
      'circle-stroke-color': '#5c4a15',
    },
  })
  map.addLayer({
    id: 'journey-active-label',
    type: 'symbol',
    source: 'journey-active-source',
    layout: {
      'text-field': ['get', 'seqLabel'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
      'text-anchor': 'center',
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': '#1b1504', 'text-halo-color': 'rgba(242,236,220,0.7)', 'text-halo-width': 1.2 },
  })

  map.addSource('places-source', {
    type: 'geojson',
    data: EMPTY_GEOJSON,
    cluster: true,
    clusterMaxZoom: 13,
    clusterRadius: 18, // 마커 원이 실제 겹칠 때만 클러스터 (마커 지름 ~21~27px) — task-76, 12~14 밑은 금지
    clusterMinPoints: 4, // 동일/근접 좌표 2~3개는 버블 대신 라벨 표시(task-84), 4개+만 클러스터
  })

  map.addLayer({
    id: 'places-circle-shadow',
    type: 'circle',
    source: 'places-source',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-radius': ['case', ['==', ['get', 'isPrimary'], true], 14, 11],
      'circle-color': 'rgba(0,0,0,0.2)',
      'circle-translate': [1, 2],
    },
  })

  map.addLayer({
    id: 'places-circle',
    type: 'circle',
    source: 'places-source',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-radius': ['case', ['==', ['get', 'isPrimary'], true], 11, 8],
      'circle-color': ['case', ['==', ['get', 'isPrimary'], true], '#c9a84c', '#58a4e8'],
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#f2ecdc',
    },
  })

  map.addLayer({
    id: 'places-label',
    type: 'symbol',
    source: 'places-source',
    filter: ['!', ['has', 'point_count']],
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 13,
      'text-anchor': ['get', 'anchor'],
      'text-offset': ['get', 'offset'],
      'text-allow-overlap': false,
      'text-ignore-placement': false,
      'text-padding': 4,
    },
    paint: {
      'text-color': '#1a1a2e',
      'text-halo-color': 'rgba(255,255,255,0.95)',
      'text-halo-width': 2,
      'text-halo-blur': 0.5,
    },
  })

  map.addLayer({
    id: 'places-cluster',
    type: 'circle',
    source: 'places-source',
    filter: ['has', 'point_count'],
    paint: {
      'circle-radius': ['step', ['get', 'point_count'], 16, 5, 22, 10, 28],
      'circle-color': '#64748b',
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#ffffff',
    },
  })

  map.addLayer({
    id: 'places-cluster-count',
    type: 'symbol',
    source: 'places-source',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 13,
    },
    paint: { 'text-color': '#ffffff' },
  })

  map.addSource('place-spider-source', { type: 'geojson', data: EMPTY_GEOJSON })

  map.addLayer({
    id: 'place-spider-circle-shadow',
    type: 'circle',
    source: 'place-spider-source',
    paint: {
      'circle-radius': ['case', ['==', ['get', 'isPrimary'], true], 14, 11],
      'circle-color': 'rgba(0,0,0,0.2)',
      'circle-translate': [1, 2],
    },
  })

  map.addLayer({
    id: 'place-spider-circle',
    type: 'circle',
    source: 'place-spider-source',
    paint: {
      'circle-radius': ['case', ['==', ['get', 'isPrimary'], true], 11, 8],
      'circle-color': ['case', ['==', ['get', 'isPrimary'], true], '#c9a84c', '#58a4e8'],
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#f2ecdc',
    },
  })

  map.addLayer({
    id: 'place-spider-label',
    type: 'symbol',
    source: 'place-spider-source',
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 13,
      'text-anchor': ['get', 'anchor'],
      'text-offset': ['get', 'offset'],
      'text-allow-overlap': false,
      'text-ignore-placement': false,
      'text-padding': 4,
    },
    paint: {
      'text-color': '#1a1a2e',
      'text-halo-color': 'rgba(255,255,255,0.95)',
      'text-halo-width': 2,
      'text-halo-blur': 0.5,
    },
  })

  // 사건 링 레이어
  map.addSource('event-ring-source', { type: 'geojson', data: EMPTY_GEOJSON })

  map.addLayer({
    id: 'event-ring-shadow',
    type: 'circle',
    source: 'event-ring-source',
    paint: {
      'circle-radius': 12,
      'circle-color': 'rgba(0,0,0,0.2)',
      'circle-translate': [1, 2],
    },
  })

  map.addLayer({
    id: 'event-ring-circle',
    type: 'circle',
    source: 'event-ring-source',
    paint: {
      'circle-radius': 9,
      'circle-color': '#f0a844',
      'circle-stroke-width': 2,
      'circle-stroke-color': '#f2ecdc',
    },
  })

  map.addLayer({
    id: 'event-ring-label',
    type: 'symbol',
    source: 'event-ring-source',
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
      'text-anchor': ['get', 'anchor'],
      'text-offset': ['get', 'offset'],
      'text-allow-overlap': false,
      'text-padding': 3,
    },
    paint: {
      'text-color': '#1a1a2e',
      'text-halo-color': 'rgba(255,255,255,0.95)',
      'text-halo-width': 2,
    },
  })

  // 비유·기적 색인 레이어(task#249) — 기본 숨김(visibility:none), MapView가 토글 버튼으로 켠다.
  map.addSource('pm-source', { type: 'geojson', data: EMPTY_GEOJSON })
  map.addLayer({
    id: 'pm-circle',
    type: 'circle',
    source: 'pm-source',
    layout: { visibility: 'none' },
    paint: {
      'circle-radius': 7,
      'circle-color': ['case', ['==', ['get', 'type'], 'miracle'], PM_TYPE_COLOR.miracle, PM_TYPE_COLOR.parable],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#f2ecdc',
    },
  })

  // 여정 번호 배지·활성 강조를 장소 마커 위로 올린다(같은 좌표에서 장소 점이 배지를 덮는 것 방지).
  // event-ring 아래에 두어 장소 클릭 시 사건 링은 그대로 위에 보이게 한다.
  for (const id of ['journey-stop-circle', 'journey-stop-label', 'journey-active-circle', 'journey-active-label']) {
    if (map.getLayer(id)) map.moveLayer(id, 'event-ring-shadow')
  }
}
