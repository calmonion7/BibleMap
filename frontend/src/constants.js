export const MOBILE_BREAKPOINT = 768 // px
export const SHEET_VH = 75 // vh — 상세 시트(SidePanel) 높이
export const JOURNEY_SHEET_VH = 42 // dvh — 모바일 탐험 하단 여정 리스트 시트 높이. App 시트 높이와 MapView 지도 padding의 단일 출처(둘이 어긋나면 시트 위 중앙정렬이 깨짐). 투어 재생 중에는 아래의 재생 카드 높이를 쓴다.
// 낮은 화면(눕힌 폰) — 여정 목록을 지도 왼쪽에 둔다. 폭 하한은 세운 폰에서 자판이 올라와 높이가 줄어도 걸리지 않게 한다.
export const SHORT_SCREEN_MIN_WIDTH = 560 // px
export const SHORT_SCREEN_MAX_HEIGHT = 500 // px
export const SHORT_SCREEN_QUERY = `(min-width: ${SHORT_SCREEN_MIN_WIDTH}px) and (max-height: ${SHORT_SCREEN_MAX_HEIGHT}px)`
// 투어 재생 카드 높이 — 카드 높이와 MapView 지도 padding의 단일 출처(둘이 어긋나면 지금 장소가 카드 뒤로 숨는다).
// 내용을 재서 정하지 않는다: 정차지가 바뀔 때마다 지도가 튄다.
export const SHORT_PLAYBACK_VH = 52 // dvh — 낮은 화면
export const PHONE_PLAYBACK_VH = 60 // dvh — 세운 폰
export const DESKTOP_PLAYBACK_VH = 60 // dvh — 컴퓨터. 아래의 최대 높이까지만 커진다
export const DESKTOP_PLAYBACK_MAX = 480 // px
export const DESKTOP_PLAYBACK_GAP = 20 // px — 컴퓨터에서 카드와 지도 아래 끝 사이의 틈
