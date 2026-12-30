import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// 라이트 테마(Day Atlas)는 옵트인 — 렌더 전에 동기 반영해 첫 페인트 깜빡임 방지(ADR-0020)
if (localStorage.getItem('biblemap-theme') === 'light') {
  document.documentElement.dataset.theme = 'light'
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// 홈 화면 앱·오프라인 열람(public/sw.js). 개발 서버에서는 저장본이 섞이지 않게 켜지 않는다.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('[ServiceWorker] 등록 실패', err))
}
