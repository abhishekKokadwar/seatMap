import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Start rendering with fallback fonts while the remote stylesheet loads.
const fonts = document.querySelector<HTMLLinkElement>('#planner-fonts')
if (fonts) {
  if (fonts.sheet) fonts.media = 'all'
  else fonts.addEventListener('load', () => { fonts.media = 'all' }, { once: true })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
