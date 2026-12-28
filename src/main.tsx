import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { firstScreenReady } from './services/screens'

registerSW({ immediate: true })

// A publicação troca o nome dos arquivos. Se a tela antiga pedir um que não existe mais, recarrega.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  const last = Number(sessionStorage.getItem('guaracamp-recarga') || 0)
  if (Date.now() - last < 30_000) return
  sessionStorage.setItem('guaracamp-recarga', String(Date.now()))
  window.location.reload()
})

void firstScreenReady().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
