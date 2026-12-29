export function blurActiveField() {
  try {
    const ae = document.activeElement
    if (ae && typeof ae.blur === 'function' && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) ae.blur()
    window.scrollTo(0, 0)
  } catch {}
}

export function createModalRegistry({ modals, fields = [], cleanups = [] }) {
  const closeByKey = (key) => {
    const entry = modals[key]
    if (!entry) return
    if (typeof entry.onClose === 'function') entry.onClose()
    if (entry.el) entry.el.hidden = true
  }

  const closeAll = ({ includeProtected = false } = {}) => {
    for (const [key, entry] of Object.entries(modals)) {
      if (!includeProtected && entry.protected) continue
      closeByKey(key)
    }
  }

  const open = (key) => {
    const entry = modals[key]
    if (!entry || !entry.el) return false
    closeAll()
    entry.el.hidden = false
    return true
  }

  const onFieldBlur = () => {
    setTimeout(() => { try { window.scrollTo(0, 0) } catch {} }, 60)
  }
  for (const el of fields) {
    if (!el) continue
    el.addEventListener('blur', onFieldBlur)
    cleanups.push(() => el.removeEventListener('blur', onFieldBlur))
  }

  for (const [key, entry] of Object.entries(modals)) {
    const node = entry.el
    if (!node) continue
    const onBackdropOrBlank = (ev) => {
      const t = ev.target
      if (t && t.classList && t.classList.contains('mm-back')) {
        blurActiveField()
        closeByKey(key)
        if (typeof entry.onDismiss === 'function') entry.onDismiss()
        return
      }
      if (t && !t.closest('input, textarea, button, label, a')) blurActiveField()
    }
    node.addEventListener('click', onBackdropOrBlank)
    cleanups.push(() => node.removeEventListener('click', onBackdropOrBlank))
  }

  const onKeyDown = (ev) => {
    if (ev.key !== 'Escape') return
    for (const [key, entry] of Object.entries(modals)) {
      if (entry.protected && entry.el && !entry.el.hidden) {
        closeByKey(key)
        if (typeof entry.onDismiss === 'function') entry.onDismiss()
        return
      }
    }
    const anyOpen = Object.values(modals).some((e) => !e.protected && e.el && !e.el.hidden)
    if (anyOpen) {
      blurActiveField()
      closeAll()
    }
  }
  document.addEventListener('keydown', onKeyDown)
  cleanups.push(() => document.removeEventListener('keydown', onKeyDown))

  return { open, close: closeByKey, closeAll, blurActiveField }
}
