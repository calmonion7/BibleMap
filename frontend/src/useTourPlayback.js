import { useCallback, useEffect, useMemo, useState } from 'react'
import { SCENE_ANIM } from './sceneAnim'

// 투어 자동재생(playback) 시퀀서 훅 (task#223, ADR-0028). 해설 카드 UI는 TourPlayback.jsx.
// 사건 단위로 진행(좌표 없는 정차지도 건너뛰지 않음 — 카메라 유지·카드만 교체).
// 카메라·경로선은 App/MapView가 idx를 구독해 구동, 이 훅은 상태만.

// 자동 진행 간격 — note 길이 비례(최소 9초). 수동 이전/다음은 항상 가능.
// 예산 상향(task#286): 장면 밀도 상향으로 드로인이 길어지므로 체류 시간이 장면 예산에 종속된다
// (ADR 260821-174856). 하한 9,000ms · 상한 14,000ms — 450ms 패널 대기 + 드로인 총 길이가
// 어떤 장면에서도 이 step 안에 완주해야 한다(규약 B6, sketches/lib.jsx 정본).
// 하한 재상향(task#303 S1, 5,000→9,000): 선 천장을 240까지 올리며 드로인 상한도 10,000ms로 늘렸다.
// 296정차지 중 가장 짧은 note(84자)가 배정된 step도 그 상한을 다 쓰는 장면을 받으면 절정 연출
// 여유가 나와야 한다(min(stepDuration) − 450 − 10,000 ≥ 1,500ms) — 역산하면 하한이 9,000이다.
// 투어 전체 재생시간은 이 상향으로 약 +42% 늘어난다(9투어 실측, ≤60% 제약 안).
export function stepDuration(note) {
  return 9000 + (note ? Math.min(note.length * 40, 5000) : 0)
}

// 실제 체류 시간 — stepDuration(손스케치 예산 공식, validate_scene_sketch_detail.py가 이 공식을 파싱하므로 모양을 바꾸지 않는다)에
// 새 SVG 애니(sceneAnim.js)가 있는 정차지는 애니를 다 보여 주는 하한을 더한다: 패널 대기 450 + 애니 길이 + 마지막 장면 1,500ms.
export function stayDuration(note, eventId) {
  const anim = SCENE_ANIM[eventId]
  return anim ? Math.max(stepDuration(note), anim.ms + 450 + 1500) : stepDuration(note)
}

export function useTourPlayback(stops) {
  const [idx, setIdx] = useState(null) // 사건 인덱스(journeyStops 기준), null = 재생 모드 아님
  const [playing, setPlaying] = useState(false)
  const total = stops ? stops.length : 0

  // 자동 진행 타이머 — 마지막 정차지에서 자동 정지(재생 모드는 유지, 종료는 ✕).
  // setState는 타이머 콜백(비동기) 안에서만 호출 — effect 본문 동기 setState 회피(cascading render).
  useEffect(() => {
    if (!playing || idx == null || total === 0) return
    const t = setTimeout(() => {
      if (idx >= total - 1) setPlaying(false)
      else setIdx(i => i + 1)
    }, stayDuration(stops[idx]?.note, stops[idx]?.eventId))
    return () => clearTimeout(t)
  }, [playing, idx, stops, total])

  const start = useCallback(() => { setIdx(0); setPlaying(true) }, [])
  const exit = useCallback(() => { setIdx(null); setPlaying(false) }, [])
  const toggle = useCallback(() => setPlaying(p => !p), [])
  const next = useCallback(() => setIdx(i => (i == null ? 0 : Math.min(i + 1, total - 1))), [total])
  const prev = useCallback(() => setIdx(i => (i == null ? 0 : Math.max(i - 1, 0))), [])

  // 안정 참조(useMemo) — App의 이탈-종료 effect가 playback을 의존성으로 안전히 쓸 수 있게.
  return useMemo(
    () => ({ idx, playing, active: idx != null, start, exit, toggle, next, prev }),
    [idx, playing, start, exit, toggle, next, prev],
  )
}
