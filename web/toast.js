export function createToastController({ toastEl, toastText, undoBtn, cleanups, onUndoSnap }) {
  let flashTimer = 0
  let undoJson = ''

  const hide = () => {
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = 0
    if (toastEl) {
      toastEl.hidden = true
      toastEl.classList.remove('undo')
    }
    if (undoBtn) undoBtn.hidden = true
    undoJson = ''
  }

  const flash = (text) => {
    if (!toastEl || !toastText) return
    undoJson = ''
    toastEl.classList.remove('undo')
    if (undoBtn) undoBtn.hidden = true
    toastText.textContent = text
    toastEl.hidden = false
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(() => {
      flashTimer = 0
      toastEl.hidden = true
    }, 1600)
  }

  const flashUndo = (label, snapshotJson) => {
    if (!toastEl || !toastText || !undoBtn) return
    undoJson = snapshotJson || ''
    toastEl.classList.add('undo')
    undoBtn.hidden = false
    toastText.textContent = '「' + label + '」を削除しました'
    toastEl.hidden = false
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(hide, 5000)
  }

  const clearUndo = () => {
    undoJson = ''
  }

  if (undoBtn) {
    const onClick = () => {
      const snap = undoJson
      if (!snap) return
      if (onUndoSnap(snap)) {
        hide()
        flash('元に戻しました')
      } else {
        flash('元に戻せませんでした')
      }
    }
    undoBtn.addEventListener('click', onClick)
    cleanups.push(() => undoBtn.removeEventListener('click', onClick))
  }

  cleanups.push(() => {
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = 0
  })

  return { flash, flashUndo, hide, clearUndo }
}
