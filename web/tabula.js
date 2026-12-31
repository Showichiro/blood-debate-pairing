import { encodeSharePayload, decodeSharePayload } from './codec.js'
import { readSavedTheme, applyHostTheme } from './theme.js'
import { createModalRegistry } from './modals.js'

const STORAGE_KEY = 'tabula_state_v1'

const ROUND_PRESETS = {
  all: { min_r: 1, max_r: 9, label: '全R' },
  r1: { min_r: 1, max_r: 1, label: 'R1のみ' },
  to2: { min_r: 1, max_r: 2, label: '〜R2' },
  from2: { min_r: 2, max_r: 9, label: 'R2〜' },
}

const stripHash = () => {
  try {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
  } catch {}
}

const parseBool = (v) => {
  const s = String(v ?? '').trim()
  const u = s.toUpperCase()
  if (u === 'TRUE' || u === '1' || u === 'ON' || u === 'YES' || u === 'Y' || s === '○' || s === '◯') return true
  if (u === 'FALSE' || u === '0' || u === 'OFF' || u === 'NO' || u === 'N' || s === '×' || s === '✕' || s === '') return false
  return null
}

const parseRound = (v) => {
  const raw = String(v ?? '').trim()
  const u = raw.toUpperCase().replace(/^R/, '')
  if (u === '' || u === '全' || u === 'ALL') return 9
  const n = Number(u)
  if (!Number.isInteger(n) || n < 1 || n > 9) return null
  return n
}

const blankAff = (name) => {
  const t = String(name || '').trim()
  return t === '' || t === '—' || t === '-' || t === '－' || t === 'なし' || t === '無し'
}

const affList = (state) => {
  const seen = []
  const push = (name) => {
    const t = String(name || '').trim()
    if (blankAff(t) || seen.indexOf(t) >= 0) return
    seen.push(t)
  }
  ;(state.teams || []).forEach((row) => push(row.aff))
  ;(state.judges || []).forEach((row) => push(row.aff))
  return seen
}

const paintChips = (host, values, current, onPick) => {
  if (!host) return
  host.replaceChildren()
  values.forEach((value) => {
    const b = document.createElement('button')
    b.type = 'button'
    const isOn = value.key === current
    b.className = 'chip' + (isOn ? ' on' : '')
    b.setAttribute('aria-pressed', isOn ? 'true' : 'false')
    b.textContent = (isOn ? '✓ ' : '') + value.label
    b.addEventListener('click', () => onPick(value.key))
    host.appendChild(b)
  })
}

const chosenAff = (typed, picked) => {
  const custom = String(typed || '').trim()
  return custom || picked || ''
}

const splitPlain = (text) => {
  const rows = []
  const dupes = []
  const seen = Object.create(null)
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('チーム名') || line.startsWith('ジャッジ名')) continue
    const cells = line.includes('\t') ? line.split('\t') : null
    const name = (cells ? cells[0] : line).trim()
    if (!name) continue
    if (seen[name]) { dupes.push(name); continue }
    seen[name] = true
    rows.push({ name, cells })
  }
  return { rows, dupes }
}

const noteText = (okCount, dupes, room, kind) => {
  const bits = [okCount > 0 ? (kind + ' ' + okCount + '件を追加できます') : '追加できる名前がありません']
  if (dupes.length) bits.push('重複を除外: ' + dupes.join('、'))
  if (room <= 0) bits.push('これ以上追加できません')
  else if (okCount > room) bits.push('上限のため ' + room + '件まで')
  return bits.join(' / ')
}

const formatMMDD = () => {
  const d = new Date()
  return String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0')
}

const parseHistoryLines = (text) => {
  const pairs = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    let line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('【') || line.startsWith('■')) continue
    const mTab = line.match(/(?:Room\s*\d+\s*:\s*)?(.+?)\s*\(Aff\)\s*vs\s*(.+?)\s*\(Neg\)/i)
    if (mTab) {
      const a = mTab[1].trim(), n = mTab[2].trim()
      if (a && n && a !== n) pairs.push({ aff: a, neg: n })
      continue
    }
    if (line.includes('|')) line = line.split('|')[0].trim()
    if (line.includes('\t')) {
      const cols = line.split('\t')
      const a = (cols[0] || '').trim(), n = (cols[1] || '').trim()
      if (a && n && a !== n) pairs.push({ aff: a, neg: n })
      continue
    }
    const mVs = line.match(/^(.+?)\s+(?:vs\.?|v\.?|×|✕)\s+(.+)$/i)
    if (mVs) {
      const a = mVs[1].trim(), n = mVs[2].trim()
      if (a && n && a !== n) pairs.push({ aff: a, neg: n })
      continue
    }
    if (line.includes(',')) {
      const cols = line.split(',')
      const a = (cols[0] || '').trim(), n = (cols[1] || '').trim()
      if (a && n && a !== n) pairs.push({ aff: a, neg: n })
    }
  }
  return pairs.slice(0, 32)
}

const shiftIndex = (value, idx) => {
  const n = Number(value) || 0
  if (n === idx) return 0
  return n > idx ? n - 1 : n
}

const download = (filename, text, mime, bom) => {
  if (!text) return false
  const blob = new Blob([bom ? '\uFEFF' + text : text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  return true
}

const stateDirtyKey = (jsonStr) => {
  if (!jsonStr) return ''
  try {
    const parsed = JSON.parse(jsonStr)
    if (parsed && typeof parsed === 'object') {
      delete parsed.tab
      delete parsed.viewer_mode
      return JSON.stringify(parsed)
    }
  } catch {}
  return jsonStr
}

export function tabulaInstall(ui, send, cleanups) {
  // Repaint Blood Canvas once Inter / IBM Plex Sans JP finish loading (zero FOIT, no autosave trigger)
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      try { if (ui && !ui.dead) send() } catch {}
    }).catch(() => {})
  }

  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ) {
    try {
      const hadController = Boolean(navigator.serviceWorker.controller)
      let swReloading = false
      const onControllerChange = () => {
        if (!hadController || swReloading) return
        swReloading = true
        try { if (typeof persistNow === 'function') persistNow() } catch {}
        location.reload()
      }
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
      cleanups.push(() => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange))

      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          const checkUpdate = () => {
            if (document.visibilityState === 'visible') reg.update().catch(() => {})
          }
          const onOnline = () => { reg.update().catch(() => {}) }
          document.addEventListener('visibilitychange', checkUpdate)
          window.addEventListener('online', onOnline)
          cleanups.push(() => {
            document.removeEventListener('visibilitychange', checkUpdate)
            window.removeEventListener('online', onOnline)
          })
        })
        .catch(() => {})
    } catch {}
  }

  const initialDark = readSavedTheme()
  applyHostTheme(initialDark, false)
  if (typeof ui.tabulaSetTheme === 'function') ui.tabulaSetTheme(initialDark)

  let autosaveDisabled = false
  let pendingHandoffJson = ''
  let lastSavedKey = ''

  const seedSavedKey = () => {
    try {
      const json = ui && !ui.dead ? ui.tabulaRead('export_state_json') : ''
      if (json) lastSavedKey = stateDirtyKey(json)
    } catch {}
  }

  const persistNow = (force = false) => {
    if (autosaveDisabled) return 'unchanged'
    try {
      if (!ui || ui.dead) return 'error'
      const json = ui.tabulaRead('export_state_json')
      if (!json) return 'error'
      const key = stateDirtyKey(json)
      if (!force && key === lastSavedKey) return 'unchanged'
      localStorage.setItem(STORAGE_KEY, json)
      lastSavedKey = key
      return 'saved'
    } catch {
      return 'error'
    }
  }

  let toastTimer = 0
  let undoActiveUntil = 0
  let lastSeenToastId = 0
  const clearToastTimer = () => {
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = 0
  }
  const scheduleAutoDismiss = (id, durationMs) => {
    clearToastTimer()
    if (id && durationMs > 0) {
      toastTimer = setTimeout(() => {
        toastTimer = 0
        if (!ui || ui.dead || typeof ui.tabulaClearToast !== 'function') return
        if (ui.tabulaClearToast(id)) send()
      }, durationMs)
    }
  }
  const showToast = (text, undoJson, durationMs) => {
    clearToastTimer()
    if (typeof ui.tabulaShowToast !== 'function') return
    const id = ui.tabulaShowToast(text, undoJson || '')
    lastSeenToastId = id || 0
    send()
    scheduleAutoDismiss(id, durationMs)
  }
  const flash = (text) => {
    undoActiveUntil = 0
    showToast(text, '', 2800)
  }
  const flashUndo = (label, snapshotJson) => {
    undoActiveUntil = Date.now() + 5000
    showToast('「' + label + '」を削除しました', snapshotJson || '', 5000)
  }
  cleanups.push(clearToastTimer)

  let saveTimer = 0
  ui.tabulaTouch = () => {
    // Sync auto-dismiss timer if Blood itself created/updated a toast (e.g., UndoToast -> '元に戻しました')
    if (typeof ui.tabulaToastId === 'function') {
      const currentId = ui.tabulaToastId()
      if (currentId > 0 && currentId !== lastSeenToastId) {
        lastSeenToastId = currentId
        scheduleAutoDismiss(currentId, 2800)
      } else if (currentId === 0) {
        lastSeenToastId = 0
      }
    }
    if (autosaveDisabled) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = 0
      const res = persistNow()
      if (res === 'error') flash('保存できません')
      else if (res === 'saved' && Date.now() >= undoActiveUntil) flash('保存済み')
    }, 400)
  }
  cleanups.push(() => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = 0
  })

  const $ = (id) => document.getElementById(id)
  const share = $('share-sheet')
  const scope = $('sh-scope')
  const preview = $('sh-preview')
  const shError = $('sh-error')
  const setShareError = (msg) => {
    if (!shError) return
    shError.textContent = msg || ''
    shError.hidden = !msg
  }
  const addTeams = $('add-teams')
  const addJudges = $('add-judges')
  const startModal = $('start-modal')
  const stTeams = $('st-teams')
  const stJudges = $('st-judges')
  const stNote = $('st-note')
  const stApply = $('st-apply')
  const histModal = $('history-modal')
  const hiLabel = $('hi-label')
  const hiText = $('hi-text')
  const hiNote = $('hi-note')
  const hiApply = $('hi-apply')
  const renameModal = $('rename-modal')
  const affModal = $('aff-modal')
  const handoffModal = $('handoff-modal')
  const atBox = $('at-names')
  const atAff = $('at-aff')
  const atNew = $('at-new-aff')
  const atNote = $('at-note')
  const atApply = $('at-apply')
  const ajBox = $('aj-names')
  const ajAff = $('aj-aff')
  const ajNew = $('aj-new-aff')
  const ajRound = $('aj-round')
  const ajNote = $('aj-note')
  const ajApply = $('aj-apply')
  const rnName = $('rn-name')
  const rnNote = $('rn-note')
  const rnDelete = $('rn-delete')
  const naName = $('na-name')
  const naNote = $('na-note')

  const modals = createModalRegistry({
    modals: {
      share: { el: share },
      addTeams: { el: addTeams },
      addJudges: { el: addJudges },
      start: { el: startModal },
      history: { el: histModal },
      rename: { el: renameModal },
      aff: { el: affModal },
      handoff: {
        el: handoffModal,
        protected: true,
        onClose: () => { pendingHandoffJson = '' },
        onDismiss: stripHash,
      },
    },
    fields: [atBox, atNew, ajBox, ajNew, stTeams, stJudges, hiLabel, hiText, rnName, naName],
    cleanups,
  })

  const rawHash = (location.hash || '').replace(/^#/, '')
  const viewToken = rawHash.startsWith('view=') ? rawHash.slice(5) : null
  const editToken = rawHash.startsWith('edit=') ? rawHash.slice(5) : null
  const modeViewQuery = (() => {
    try { return new URLSearchParams(location.search).get('mode') === 'view' } catch { return false }
  })()
  const isLockedViewBoot = viewToken !== null || (modeViewQuery && editToken === null)

  if (isLockedViewBoot) {
    autosaveDisabled = true
    ui.tabulaSetViewerLocked(true)
    if (viewToken === null) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY)
        if (saved && !ui.tabulaImport(saved)) flash('保存データを読めませんでした')
      } catch {
        flash('保存データを読めませんでした')
      }
      ui.tabulaSetViewerLocked(true)
    } else if (viewToken.length > 0) {
      decodeSharePayload(viewToken).then((json) => {
        if (!json || !ui.tabulaImport(json)) {
          flash('共有リンクを読み込めませんでした')
          return
        }
        ui.tabulaSetViewerLocked(true)
        send()
      })
    } else {
      flash('共有リンクを読み込めませんでした')
    }
  } else {
    let savedRaw = null
    try {
      savedRaw = localStorage.getItem(STORAGE_KEY)
      if (savedRaw && !ui.tabulaImport(savedRaw)) flash('保存データを読めませんでした')
    } catch {
      flash('保存データを読めませんでした')
    }
    if (editToken !== null) {
      decodeSharePayload(editToken).then((incomingJson) => {
        if (!incomingJson) {
          stripHash()
          flash('引き継ぎリンクを読み込めませんでした')
          return
        }
        let hasOwnTournament = false
        if (savedRaw) {
          try {
            const parsed = JSON.parse(savedRaw)
            if (parsed && parsed.is_sample === false) hasOwnTournament = true
          } catch {}
        }
        if (hasOwnTournament && handoffModal) {
          pendingHandoffJson = incomingJson
          handoffModal.hidden = false
        } else {
          if (!ui.tabulaImport(incomingJson)) {
            stripHash()
            flash('引き継ぎリンクを読み込めませんでした')
            return
          }
          send()
          persistNow(true)
          stripHash()
          flash('引き継ぎデータを読み込みました')
        }
      })
    }
  }
  // Seed dirty key after initial boot load/import so non-mutating clicks never phantom-save
  seedSavedKey()

  const readOrNull = (name) => {
    try { return ui.tabulaRead(name) } catch { return '' }
  }
  const readState = () => {
    try { return JSON.parse(readOrNull('export_state_json') || '') } catch { return null }
  }
  const applyRoster = (teams, judges) => {
    try {
      if (!ui.tabulaMasterImport(JSON.stringify({ teams, judges }))) return false
      send()
      persistNow()
      return true
    } catch {
      return false
    }
  }
  const copyText = async (text, okMsg, closeShareOnOk = false) => {
    if (!text) {
      if (closeShareOnOk) setShareError('出力に失敗しました')
      else flash('出力に失敗しました')
      return false
    }
    try {
      await navigator.clipboard.writeText(text)
      if (closeShareOnOk) {
        setShareError('')
        modals.close('share')
      }
      flash(okMsg)
      return true
    } catch {
      if (closeShareOnOk) setShareError('コピーに失敗しました')
      else flash('コピーに失敗しました')
      return false
    }
  }
  const on = (id, fn) => {
    const node = $(id)
    if (!node) return
    node.addEventListener('click', fn)
    cleanups.push(() => node.removeEventListener('click', fn))
  }
  const onInput = (el, fn) => {
    if (!el) return
    el.addEventListener('input', fn)
    cleanups.push(() => el.removeEventListener('input', fn))
  }

  let shareRound = 0
  let teamAffPick = ''
  let judgeAffPick = ''
  let judgeRoundPick = 'all'
  let renameKind = 'team'
  let renameIdx = 0
  let affKind = 'team'
  let affIdx = 0

  const roundCountFromState = () => {
    try {
      const parsed = JSON.parse(readOrNull('export_state_json') || '{}')
      const rooms = Math.max(1, Number(parsed.rooms_per_round) || 1)
      const mc = Number(parsed.match_count) || 0
      return mc <= 0 ? 1 : Math.max(1, Math.ceil(mc / rooms))
    } catch {
      return 1
    }
  }
  const readRoundText = (round) => {
    try {
      if (typeof ui.tabulaReadRound === 'function') return ui.tabulaReadRound(round) || ''
    } catch {}
    return round === 0 ? (readOrNull('export_schedule_text') || '') : ''
  }
  const refreshShare = () => {
    if (!scope || !preview) return
    const rounds = roundCountFromState()
    if (shareRound > rounds) shareRound = 0
    scope.replaceChildren()
    const addPill = (label, value) => {
      const b = document.createElement('button')
      b.type = 'button'
      const isOn = value === shareRound
      b.setAttribute('aria-pressed', isOn ? 'true' : 'false')
      b.textContent = (isOn ? '✓ ' : '') + label
      if (isOn) b.className = 'on'
      b.addEventListener('click', () => {
        shareRound = value
        refreshShare()
      })
      scope.appendChild(b)
    }
    addPill('全R', 0)
    for (let r = 1; r <= rounds; r++) addPill('R' + r, r)
    preview.textContent = readRoundText(shareRound)
  }

  const paintAffChips = (host, state, current, setCurrent) => {
    const values = [{ key: '', label: '所属なし' }].concat(affList(state || {}).map((name) => ({ key: name, label: name })))
    paintChips(host, values, current, (key) => {
      setCurrent(key)
      paintAffChips(host, state, key, setCurrent)
    })
  }

  const refreshTeamAdd = () => {
    const state = readState()
    const existing = ((state && state.teams) || []).map((row) => String(row.name || '').trim())
    const parsed = splitPlain(atBox ? atBox.value : '')
    const room = Math.max(0, 24 - existing.length)
    const fresh = []
    const dupes = parsed.dupes.slice()
    parsed.rows.forEach((row) => {
      if (existing.indexOf(row.name) >= 0 || fresh.some((item) => item.name === row.name)) dupes.push(row.name)
      else fresh.push(row)
    })
    const take = fresh.slice(0, room)
    if (atNote) atNote.textContent = noteText(take.length, dupes, room, 'チーム')
    if (atApply) {
      atApply.disabled = take.length === 0
      atApply.textContent = '追加する（' + take.length + '件）'
    }
    return { state, take, room }
  }

  const refreshJudgeAdd = () => {
    const state = readState()
    const existing = ((state && state.judges) || []).map((row) => String(row.name || '').trim())
    const parsed = splitPlain(ajBox ? ajBox.value : '')
    const room = Math.max(0, 32 - existing.length)
    const fresh = []
    const dupes = parsed.dupes.slice()
    parsed.rows.forEach((row) => {
      if (existing.indexOf(row.name) >= 0 || fresh.some((item) => item.name === row.name)) dupes.push(row.name)
      else fresh.push(row)
    })
    const take = fresh.slice(0, room)
    if (ajNote) ajNote.textContent = noteText(take.length, dupes, room, 'ジャッジ')
    if (ajApply) {
      ajApply.disabled = take.length === 0
      ajApply.textContent = '追加する（' + take.length + '件）'
    }
    return { state, take, room }
  }

  const refreshStartModal = () => {
    const tParsed = splitPlain(stTeams ? stTeams.value : '')
    const jParsed = splitPlain(stJudges ? stJudges.value : '')
    const tTake = tParsed.rows.slice(0, 24)
    const jTake = jParsed.rows.slice(0, 32)
    const bits = ['登録予定: ' + tTake.length + 'チーム · ' + jTake.length + 'ジャッジ']
    const dupes = tParsed.dupes.concat(jParsed.dupes)
    if (dupes.length) bits.push('重複を除外: ' + dupes.join('、'))
    if (tParsed.rows.length > 24) bits.push('チームは上限24件まで')
    if (jParsed.rows.length > 32) bits.push('ジャッジは上限32件まで')
    if (stNote) stNote.textContent = bits.join(' / ')
    if (stApply) stApply.disabled = tTake.length === 0 && jTake.length === 0
    return { tTake, jTake }
  }

  const refreshHistoryModal = () => {
    const pairs = parseHistoryLines(hiText ? hiText.value : '')
    if (hiNote) hiNote.textContent = '抽出できた対戦: ' + pairs.length + '試合'
    if (hiApply) {
      hiApply.disabled = pairs.length === 0
      hiApply.textContent = '履歴に追加（' + pairs.length + '試合）'
    }
    return pairs
  }

  const openShare = () => {
    if (!share) return
    shareRound = 0
    setShareError('')
    refreshShare()
    modals.open('share')
  }
  const openAddTeams = () => {
    const state = readState()
    if (!addTeams || !state) return
    teamAffPick = ''
    if (atBox) atBox.value = ''
    if (atNew) atNew.value = ''
    paintAffChips(atAff, state, teamAffPick, (key) => { teamAffPick = key; if (atNew) atNew.value = '' })
    refreshTeamAdd()
    modals.open('addTeams')
    if (atBox) atBox.focus()
  }
  const openAddJudges = () => {
    const state = readState()
    if (!addJudges || !state) return
    judgeAffPick = ''
    judgeRoundPick = 'all'
    if (ajBox) ajBox.value = ''
    if (ajNew) ajNew.value = ''
    paintAffChips(ajAff, state, judgeAffPick, (key) => { judgeAffPick = key; if (ajNew) ajNew.value = '' })
    const paintJudgeRounds = () => {
      paintChips(ajRound, Object.keys(ROUND_PRESETS).map((key) => ({ key, label: ROUND_PRESETS[key].label })), judgeRoundPick, (key) => {
        judgeRoundPick = key
        paintJudgeRounds()
      })
    }
    paintJudgeRounds()
    refreshJudgeAdd()
    modals.open('addJudges')
    if (ajBox) ajBox.focus()
  }
  const openStartModal = () => {
    if (!startModal) return
    if (stTeams) stTeams.value = ''
    if (stJudges) stJudges.value = ''
    refreshStartModal()
    modals.open('start')
    if (stTeams) stTeams.focus()
  }
  const openHistoryModal = () => {
    if (!histModal) return
    if (hiLabel) hiLabel.value = ''
    if (hiText) hiText.value = ''
    refreshHistoryModal()
    modals.open('history')
    if (hiText) hiText.focus()
  }
  const openRename = (kind, idx) => {
    const state = readState()
    if (!renameModal || !state || !rnName) return
    const list = kind === 'judge' ? state.judges : state.teams
    if (!list || idx < 0 || idx >= list.length) return
    renameKind = kind
    renameIdx = idx
    rnName.value = list[idx].name || ''
    if (rnNote) rnNote.textContent = ''
    const guardDelete = (Number(state.match_count) || 0) > 0
    if (rnDelete) rnDelete.disabled = guardDelete && (kind === 'team' ? list.length <= 2 : list.length <= 1)
    modals.open('rename')
    rnName.focus()
  }
  const openNewAff = (kind, idx) => {
    const state = readState()
    if (!affModal || !state || !naName) return
    const list = kind === 'judge' ? state.judges : state.teams
    if (!list || idx < 0 || idx >= list.length) return
    affKind = kind
    affIdx = idx
    naName.value = ''
    if (naNote) naNote.textContent = ''
    modals.open('aff')
    naName.focus()
  }

  const recordCurrentHistory = () => {
    const state = readState()
    if (!state || !state.teams || !state.match_count) {
      flash('記録できる対戦がありません')
      return
    }
    const pairs = []
    for (let m = 0; m < state.match_count; m++) {
      const a = state.teams[state.aff[m]]
      const n = state.teams[state.neg[m]]
      if (a && n && a.name && n.name && a.name !== n.name) pairs.push({ aff: a.name, neg: n.name })
    }
    if (!pairs.length) {
      flash('記録できる対戦がありません')
      return
    }
    if (!ui.tabulaAppendHistory(JSON.stringify({ label: formatMMDD() + ' 記録', pairs }))) {
      flash('履歴に記録できませんでした')
      return
    }
    modals.close('share')
    send()
    persistNow()
    flash('練習履歴に記録しました（' + pairs.length + '試合）')
  }

  const applyStartFresh = (teams, judges, toastMsg) => {
    try {
      if (!ui.tabulaStartFresh(JSON.stringify({ teams, judges }))) {
        flash('開始できませんでした')
        return false
      }
      send()
      persistNow()
      modals.close('start')
      flash(toastMsg)
      return true
    } catch {
      flash('開始できませんでした')
      return false
    }
  }

  const deletePerson = () => {
    const before = readOrNull('export_state_json')
    const state = readState()
    if (!before || !state) { flash('削除できませんでした'); return }
    const key = renameKind === 'judge' ? 'judges' : 'teams'
    const list = (state[key] || []).slice()
    if (renameIdx < 0 || renameIdx >= list.length) return
    const guardDelete = (Number(state.match_count) || 0) > 0
    if (guardDelete && renameKind === 'team' && list.length <= 2) return
    if (guardDelete && renameKind === 'judge' && list.length <= 1) return
    const removed = String(list[renameIdx].name || '')
    list.splice(renameIdx, 1)
    const teams = renameKind === 'team' ? list : state.teams
    const judges = renameKind === 'judge' ? list : state.judges
    if (!applyRoster(teams, judges)) { flash('削除できませんでした'); return }
    const after = readState()
    if (after) {
      if (renameKind === 'team') {
        after.ng_team = (after.ng_team || []).map((n) => shiftIndex(n, renameIdx))
        after.aff = (after.aff || []).map((n) => shiftIndex(n, renameIdx))
        after.neg = (after.neg || []).map((n) => shiftIndex(n, renameIdx))
      } else {
        after.ng_judge = (after.ng_judge || []).map((n) => shiftIndex(n, renameIdx))
        after.j1 = (after.j1 || []).map((n) => shiftIndex(n, renameIdx))
        after.j2 = (after.j2 || []).map((n) => shiftIndex(n, renameIdx))
        after.j3 = (after.j3 || []).map((n) => shiftIndex(n, renameIdx))
        after.j4 = (after.j4 || []).map((n) => shiftIndex(n, renameIdx))
        after.j5 = (after.j5 || []).map((n) => shiftIndex(n, renameIdx))
      }
      try {
        if (ui.tabulaImport(JSON.stringify(after))) { send(); persistNow() }
      } catch {}
    }
    modals.close('rename')
    flashUndo(removed, before)
  }

  // Share & export buttons
  const printSheet = $('print-sheet')
  const readSvgForRound = (roundNum) => {
    try {
      if (typeof ui.tabulaReadSvgRound === 'function') return ui.tabulaReadSvgRound(roundNum) || ''
    } catch {}
    return ''
  }
  const populatePrintSheet = (roundNum) => {
    if (!printSheet) return false
    printSheet.replaceChildren()
    const makeSvgWrap = (className, vbY, vbH, defsHtml, bodyHtml) => {
      const wrap = document.createElement('div')
      wrap.className = className
      wrap.innerHTML =
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${vbH}" viewBox="0 ${vbY} 1200 ${vbH}" preserveAspectRatio="xMidYMin meet">` +
        defsHtml +
        bodyHtml +
        `</svg>`
      printSheet.appendChild(wrap)
    }
    const rawSvg = readSvgForRound(roundNum >= 1 ? roundNum : 0)
    if (!rawSvg) return false
    const cleanSvg = rawSvg.replace(/^\s*<\?xml[^>]*\?>\s*/, '')
    // Single-round print: emit the complete single-round poster directly
    if (roundNum >= 1) {
      const wrap = document.createElement('div')
      wrap.className = 'print-round'
      wrap.innerHTML = cleanSvg
      printSheet.appendChild(wrap)
      return true
    }
    // Multi-round print (全R): split into shared header + per-round cards (no repeated headers, no forced page breaks)
    const doc = new DOMParser().parseFromString(cleanSvg, 'image/svg+xml')
    const rootSvg = doc.querySelector('svg')
    const defsEl = rootSvg ? rootSvg.querySelector('defs') : null
    const defsHtml = defsEl ? defsEl.outerHTML : ''
    const headerEl = rootSvg ? rootSvg.querySelector('[data-print-part="header"]') : null
    const roundEls = rootSvg ? [...rootSvg.querySelectorAll('[data-print-part="round"]')] : []
    const footerEl = rootSvg ? rootSvg.querySelector('[data-print-part="footer"]') : null
    if (!headerEl || roundEls.length === 0) {
      const wrap = document.createElement('div')
      wrap.className = 'print-round'
      wrap.innerHTML = cleanSvg
      printSheet.appendChild(wrap)
      return true
    }
    const hdrH = Number(headerEl.getAttribute('data-h')) || 136
    makeSvgWrap('print-header', 0, hdrH, defsHtml, headerEl.outerHTML)
    for (const rEl of roundEls) {
      const ry = Number(rEl.getAttribute('data-y')) || 0
      const rh = Number(rEl.getAttribute('data-h')) || 200
      makeSvgWrap('print-round', ry - 2, rh + 4, defsHtml, rEl.outerHTML)
    }
    if (footerEl) {
      const fy = Number(footerEl.getAttribute('data-y')) || 0
      const fh = Number(footerEl.getAttribute('data-h')) || 46
      makeSvgWrap('print-footer', fy, fh, defsHtml, footerEl.outerHTML)
    }
    return true
  }
  const onBeforePrint = () => {
    if (printSheet && !printSheet.children.length) {
      populatePrintSheet(0)
    }
  }
  window.addEventListener('beforeprint', onBeforePrint)
  cleanups.push(() => window.removeEventListener('beforeprint', onBeforePrint))

  const printPoster = () => {
    setShareError('')
    modals.close('share')
    if (!populatePrintSheet(shareRound)) {
      flash('印刷用データの生成に失敗しました')
      return
    }
    const trigger = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try { window.print() } catch { flash('印刷プレビューを開けませんでした') }
        })
      })
    }
    if (document.fonts && document.fonts.ready) {
      Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 600))]).then(trigger)
    } else {
      trigger()
    }
  }
  on('sh-svg', () => {
    const svg = readSvgForRound(shareRound)
    const fname = shareRound > 0 ? ('tabula-r' + shareRound + '.svg') : 'tabula-schedule.svg'
    if (download(fname, svg, 'image/svg+xml;charset=utf-8', false)) {
      setShareError('')
      modals.close('share')
      flash('掲示用 SVG を書き出しました')
    } else {
      setShareError('出力に失敗しました')
    }
  })
  on('sh-print', printPoster)
  on('sh-csv', () => {
    if (download('tabula-schedule.csv', readOrNull('export_schedule_csv'), 'text/csv;charset=utf-8', true)) {
      setShareError('')
      modals.close('share')
      flash('CSV を書き出しました')
    } else {
      setShareError('出力に失敗しました')
    }
  })
  on('sh-json-save', () => {
    if (download('tabula-backup.json', readOrNull('export_state_json'), 'application/json;charset=utf-8', false)) {
      setShareError('')
      modals.close('share')
      flash('バックアップを保存しました')
    } else {
      setShareError('出力に失敗しました')
    }
  })
  on('sh-json-load', () => { setShareError(''); const input = $('io-file'); if (input) input.click() })
  const file = $('io-file')
  if (file) {
    const onFile = () => {
      const picked = file.files && file.files[0]
      file.value = ''
      if (!picked) return
      const reader = new FileReader()
      reader.onload = () => {
        const raw = typeof reader.result === 'string' ? reader.result : ''
        try {
          if (!ui.tabulaImport(raw)) {
            if (share && !share.hidden) setShareError('読み込めませんでした（JSON形式を確認してください）')
            else flash('読み込めませんでした')
            return
          }
          send()
          persistNow(true)
          setShareError('')
          modals.close('share')
          flash('バックアップを復元しました')
        } catch {
          if (share && !share.hidden) setShareError('読み込めませんでした（JSON形式を確認してください）')
          else flash('読み込めませんでした')
        }
      }
      reader.onerror = () => {
        if (share && !share.hidden) setShareError('ファイルを読み込めませんでした')
        else flash('読み込めませんでした')
      }
      reader.readAsText(picked)
    }
    file.addEventListener('change', onFile)
    cleanups.push(() => file.removeEventListener('change', onFile))
  }

  on('sh-copy', () => copyText(preview ? preview.textContent : '', 'コピーしました', true))
  on('sh-link-view', async () => {
    const json = readOrNull('export_state_json')
    if (!json) { setShareError('出力に失敗しました'); return }
    const token = await encodeSharePayload(json)
    await copyText(location.origin + location.pathname + '#view=' + token, '閲覧専用リンクをコピーしました', true)
  })
  on('sh-link-edit', async () => {
    const json = readOrNull('export_state_json')
    if (!json) { setShareError('出力に失敗しました'); return }
    const token = await encodeSharePayload(json)
    await copyText(location.origin + location.pathname + '#edit=' + token, '引き継ぎリンクをコピーしました', true)
  })
  on('sh-record-history', recordCurrentHistory)
  on('sh-cancel', () => modals.close('share'))

  // Handoff modal
  on('ho-cancel', () => { modals.close('handoff'); stripHash() })
  on('ho-apply', () => {
    const incoming = pendingHandoffJson
    modals.close('handoff')
    if (!incoming || !ui.tabulaImport(incoming)) {
      stripHash()
      flash('引き継ぎリンクを読み込めませんでした')
      return
    }
    send()
    persistNow()
    stripHash()
    flash('引き継ぎデータを読み込みました')
  })

  // History modal
  on('hi-cancel', () => modals.close('history'))
  onInput(hiText, refreshHistoryModal)
  on('hi-apply', () => {
    const pairs = refreshHistoryModal()
    if (!pairs.length) return
    const label = (hiLabel ? hiLabel.value.trim() : '') || (formatMMDD() + ' 貼付')
    if (!ui.tabulaAppendHistory(JSON.stringify({ label, pairs }))) {
      flash('履歴に追加できませんでした')
      return
    }
    modals.close('history')
    send()
    persistNow()
    flash('練習履歴に追加しました（' + pairs.length + '試合）')
  })

  // Start fresh modal
  on('st-cancel', () => modals.close('start'))
  onInput(stTeams, refreshStartModal)
  onInput(stJudges, refreshStartModal)
  on('st-empty', () => applyStartFresh([], [], '空の大会を開始しました'))
  on('st-apply', () => {
    const plan = refreshStartModal()
    if (plan.tTake.length === 0 && plan.jTake.length === 0) return
    const teams = plan.tTake.map((row) => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        return { name: row.name, aff: String(row.cells[1] || '').trim(), active: active !== false }
      }
      return { name: row.name, aff: '', active: true }
    })
    const judges = plan.jTake.map((row) => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        const minR = parseRound(row.cells[3] == null || String(row.cells[3]).trim() === '' ? '1' : row.cells[3])
        const maxR = parseRound(row.cells[4] == null || String(row.cells[4]).trim() === '' ? '9' : row.cells[4])
        return {
          name: row.name,
          aff: String(row.cells[1] || '').trim(),
          active: active !== false,
          min_r: minR == null ? 1 : minR,
          max_r: maxR == null ? 9 : maxR,
        }
      }
      return { name: row.name, aff: '', active: true, min_r: 1, max_r: 9 }
    })
    applyStartFresh(teams, judges, teams.length + 'チーム・' + judges.length + 'ジャッジを登録しました（所属を設定できます）')
  })

  // Bulk add modals
  on('at-cancel', () => modals.close('addTeams'))
  on('aj-cancel', () => modals.close('addJudges'))
  onInput(atBox, refreshTeamAdd)
  onInput(ajBox, refreshJudgeAdd)
  onInput(atNew, refreshTeamAdd)
  onInput(ajNew, refreshJudgeAdd)
  on('at-apply', () => {
    const plan = refreshTeamAdd()
    if (!plan.state || !plan.take.length) return
    const affFallback = chosenAff(atNew ? atNew.value : '', teamAffPick)
    const added = plan.take.map((row) => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        return { name: row.name, aff: String(row.cells[1] || '').trim(), active: active !== false }
      }
      return { name: row.name, aff: affFallback, active: true }
    })
    if (!applyRoster(plan.state.teams.concat(added), plan.state.judges)) { flash('追加できませんでした'); return }
    modals.close('addTeams')
    flash(added.length + 'チームを追加しました')
  })
  on('aj-apply', () => {
    const plan = refreshJudgeAdd()
    if (!plan.state || !plan.take.length) return
    const affFallback = chosenAff(ajNew ? ajNew.value : '', judgeAffPick)
    const preset = ROUND_PRESETS[judgeRoundPick] || ROUND_PRESETS.all
    const added = plan.take.map((row) => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        const minR = parseRound(row.cells[3] == null || String(row.cells[3]).trim() === '' ? '1' : row.cells[3])
        const maxR = parseRound(row.cells[4] == null || String(row.cells[4]).trim() === '' ? '9' : row.cells[4])
        return {
          name: row.name,
          aff: String(row.cells[1] || '').trim(),
          active: active !== false,
          min_r: minR == null ? 1 : minR,
          max_r: maxR == null ? 9 : maxR,
        }
      }
      return { name: row.name, aff: affFallback, active: true, min_r: preset.min_r, max_r: preset.max_r }
    })
    if (!applyRoster(plan.state.teams, plan.state.judges.concat(added))) { flash('追加できませんでした'); return }
    modals.close('addJudges')
    flash(added.length + 'ジャッジを追加しました')
  })

  // Rename / Delete & New Affiliation modals
  on('rn-cancel', () => modals.close('rename'))
  on('rn-save', () => {
    const state = readState()
    const name = rnName ? rnName.value.trim() : ''
    if (!state || !name) { if (rnNote) rnNote.textContent = '名前を入力してください'; return }
    const key = renameKind === 'judge' ? 'judges' : 'teams'
    const list = (state[key] || []).slice()
    if (list.some((row, i) => i !== renameIdx && String(row.name || '').trim() === name)) {
      if (rnNote) rnNote.textContent = '同じ名前があります'
      return
    }
    list[renameIdx] = Object.assign({}, list[renameIdx], { name })
    const teams = renameKind === 'team' ? list : state.teams
    const judges = renameKind === 'judge' ? list : state.judges
    if (!applyRoster(teams, judges)) { flash('保存できませんでした'); return }
    modals.close('rename')
    flash('名前を保存しました')
  })
  on('rn-delete', deletePerson)
  on('na-cancel', () => modals.close('aff'))
  on('na-save', () => {
    const state = readState()
    const name = naName ? naName.value.trim() : ''
    if (!state || !name) { if (naNote) naNote.textContent = '所属名を入力してください'; return }
    const key = affKind === 'judge' ? 'judges' : 'teams'
    const list = (state[key] || []).slice()
    if (!list[affIdx]) return
    list[affIdx] = Object.assign({}, list[affIdx], { aff: name })
    const teams = affKind === 'team' ? list : state.teams
    const judges = affKind === 'judge' ? list : state.judges
    if (!applyRoster(teams, judges)) { flash('保存できませんでした'); return }
    modals.close('aff')
    flash('所属を設定しました')
  })

  // Declarative Wasm -> Host action dispatch table
  const ACTIONS = {
    1: openShare,
    2: openAddTeams,
    3: openAddJudges,
    4: openStartModal,
    5: openHistoryModal,
    6: () => setTimeout(() => recordCurrentHistory(), 0),
    7: () => applyHostTheme(false, true),
    8: () => applyHostTheme(true, true),
  }

  const dispatchAction = (action) => {
    const fn = ACTIONS[action]
    if (fn) { fn(); return }
    if (action >= 100 && action < 200) openRename('team', action - 100)
    else if (action >= 200 && action < 300) openRename('judge', action - 200)
    else if (action >= 300 && action < 400) openNewAff('team', action - 300)
    else if (action >= 400 && action < 500) openNewAff('judge', action - 400)
  }

  const rawStep = ui.step.bind(ui)
  ui.step = (now, type, mods, a, b) => {
    const frame = rawStep(now, type, mods, a, b)
    let action = 0
    try {
      if (typeof ui.tabulaPoll === 'function') action = ui.tabulaPoll()
    } catch {
      action = 0
    }
    if (action) dispatchAction(action)
    return frame
  }
}
