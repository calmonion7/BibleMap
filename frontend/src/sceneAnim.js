// 새 SVG 장면 애니메이션(960×480, 약 18초)으로 대체한 정차지 — eventId → 정적 빌드(public/scene-anim/<eventId>/).
// 여기 없는 정차지는 기존 손스케치(sketches/*.jsx)를 그대로 쓴다(장면별 폴백, tourSketches.jsx).
// 빌드: .claude/skills/scene-animation/tools/build_static.py <시험 복사본> frontend/public/scene-anim/<eventId>
// ms = 애니 길이(초×1000) — 체류 시간(useTourPlayback.stepDuration)이 이만큼 다 보여 준다.
export const SCENE_ANIM = {
  'authored-david-goliath-gath': { ms: 18000 },
  'authored-saul-gibeah-spear': { ms: 18000 },
  'authored-solomon-jerusalem-two-mothers': { ms: 18000 },
  'authored-solomon-jerusalem-david-charge': { ms: 18000 },
  'authored-david-nathan-covenant': { ms: 18000 },
  'authored-david-en-gedi-saul': { ms: 18000 },
  'authored-saul-mizpah-chosen': { ms: 18000 },
  'authored-solomon-jerusalem-birth': { ms: 18000 },
  'authored-david-ramah-samuel': { ms: 18000 },
  'authored-david-gibeah-harp': { ms: 18000 },
  'authored-david-ziklag-base': { ms: 18000 },
  'authored-david-gath-achish': { ms: 18000 },
  'authored-saul-gilgal-amalek': { ms: 18000 },
  'authored-david-nob-priests': { ms: 27200 },
  'authored-saul-nob-massacre': { ms: 21100 },
  'authored-david-adullam-cave': { ms: 20800 },
  'authored-solomon-jerusalem-apostasy': { ms: 31200 },
  'authored-solomon-jerusalem-sheba': { ms: 16000 },
}

export const sceneAnimSrc = eventId => `${import.meta.env.BASE_URL}scene-anim/${eventId}/index.html`
