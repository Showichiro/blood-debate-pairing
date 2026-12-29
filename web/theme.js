export const THEME_KEY = 'tabula_theme'

export function readSavedTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark'
  } catch {
    return false
  }
}

export function applyHostTheme(isDark, persist = false) {
  const mode = isDark ? 'dark' : 'light'
  document.documentElement.dataset.theme = mode
  const meta = document.getElementById('meta-theme-color') || document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', isDark ? '#0B0B0E' : '#f7f7f5')
  if (persist) {
    try { localStorage.setItem(THEME_KEY, mode) } catch {}
  }
}
