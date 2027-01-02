import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const wasmPath = path.resolve(import.meta.dirname, '..', 'docs', 'surface.wasm')

function createApp() {
  const bytes = fs.readFileSync(wasmPath)
  const mod = new WebAssembly.Module(bytes)
  const inst = new WebAssembly.Instance(mod, {})
  const e = inst.exports
  const enc = new TextEncoder()
  const dec = new TextDecoder()
  const base = e.memory.grow(4) * 65536
  const cap = 65536
  const h = e.open_surface(1280, 900, 0)

  const readStr = (fn, ...args) => {
    const n = fn(h, ...args, base, cap) >>> 0
    return dec.decode(new Uint8Array(e.memory.buffer, base, n))
  }
  const writeCall = (fn, text) => {
    const b = enc.encode(text)
    new Uint8Array(e.memory.buffer, base, b.length).set(b)
    return !!fn(h, base, b.length)
  }
  const getState = () => JSON.parse(readStr(e.export_state_json))
  const setState = (obj) => writeCall(e.import_state_json, JSON.stringify(obj))

  return { mod, e, h, readStr, writeCall, getState, setState }
}

test('surface.wasm has zero imports', () => {
  const bytes = fs.readFileSync(wasmPath)
  const mod = new WebAssembly.Module(bytes)
  assert.equal(WebAssembly.Module.imports(mod).length, 0)
})

test('default theme is Warm Paper Light (0), toggles cleanly, and is excluded from PersistV2 JSON', () => {
  const { e, h, getState } = createApp()
  assert.equal(e.get_theme(h), 0)
  assert.equal(e.set_theme(h, 1), 1)
  assert.equal(e.get_theme(h), 1)
  assert.equal(e.set_theme(h, 0), 1)
  assert.equal(e.get_theme(h), 0)
  assert.equal('is_dark' in getState(), false)
})

test('import_state_json normalizes even judge counts (2->3, 4->5) and rejects out-of-range (0, 6)', () => {
  const { getState, setState } = createApp()
  const s0 = getState()
  for (const [input, expected] of [[1, 1], [2, 3], [3, 3], [4, 5], [5, 5]]) {
    assert.equal(setState({ ...s0, judges_per_match: input }), true)
    assert.equal(getState().judges_per_match, expected, `expected ${input} -> ${expected}`)
  }
  assert.equal(setState({ ...s0, judges_per_match: 0 }), false)
  assert.equal(setState({ ...s0, judges_per_match: 6 }), false)
})

test('PersistV2 round-trip and legacy 3-slot JSON compatibility', () => {
  const { getState, setState } = createApp()
  const s0 = getState()
  assert.equal(setState(s0), true)
  const s1 = getState()
  assert.equal(s1.teams.length, s0.teams.length)
  assert.equal(s1.judges.length, s0.judges.length)

  const legacy = { ...s0 }
  delete legacy.j4
  delete legacy.j5
  assert.equal(setState(legacy), true)
  assert.equal(getState().j4.length, s0.match_count)
  assert.equal(getState().j5.length, s0.match_count)
})

test('start_fresh_tournament clears sample flag and history cleanly', () => {
  const { e, writeCall, getState } = createApp()
  const ok = writeCall(
    e.start_fresh_tournament,
    JSON.stringify({
      teams: [
        { name: '早稲田A', aff: '早稲田', active: true },
        { name: '慶應A', aff: '慶應', active: true },
        { name: '東大A', aff: '東大', active: true },
        { name: '上智A', aff: '上智', active: true },
      ],
      judges: [
        { name: '佐藤', aff: '', active: true, min_r: 1, max_r: 9 },
        { name: '鈴木', aff: '', active: true, min_r: 1, max_r: 9 },
      ],
    }),
  )
  assert.equal(ok, true)
  const st = getState()
  assert.equal(st.is_sample, false)
  assert.equal(st.teams.length, 4)
  assert.equal(st.judges.length, 2)
  assert.equal(st.history.length, 0)
})

test('append_history_session records sessions and caps at 5 newest-first', () => {
  const { e, writeCall, getState } = createApp()
  const s0 = getState()
  for (let i = 1; i <= 7; i++) {
    const ok = writeCall(
      e.append_history_session,
      JSON.stringify({
        label: `Session ${i}`,
        pairs: [{ aff: s0.teams[0].name, neg: s0.teams[1].name }],
      }),
    )
    assert.equal(ok, true)
  }
  const hist = getState().history
  assert.equal(hist.length, 5)
  assert.equal(hist[0].label, 'Session 7')
  assert.equal(hist[4].label, 'Session 3')
})

test('schedule text, round text, CSV, and master TSV exports include active judges', () => {
  const { e, readStr, getState, setState } = createApp()
  const s0 = getState()
  assert.equal(setState({ ...s0, judges_per_match: 5 }), true)

  const txt = readStr(e.export_schedule_text)
  assert.match(txt, /【Tabula 対戦表】/)
  const firstJudgeLine = txt.split('\n').find((l) => l.includes('Judge:')) || ''
  assert.equal(firstJudgeLine.split('Judge:')[1].trim().split(' / ').length, 5)

  const r1 = readStr(e.export_schedule_text_round, 1)
  assert.match(r1, /Round 1/)
  assert.doesNotMatch(r1, /Round 2/)

  const csv = readStr(e.export_schedule_csv)
  assert.match(csv, /ラウンド,会場,固定,Aff,Neg,ジャッジ,判定/)

  const tsv = readStr(e.export_master_tsv)
  assert.ok(tsv.length > 0)
})

test('docs/sw.js is stamped with cache version and precaches only existing files in docs/', () => {
  const docsDir = path.resolve(import.meta.dirname, '..', 'docs')
  const swPath = path.join(docsDir, 'sw.js')
  assert.equal(fs.existsSync(swPath), true, 'missing docs/sw.js')
  const sw = fs.readFileSync(swPath, 'utf8')
  assert.equal(sw.includes('__ASSET_VER__'), false, 'unstamped __ASSET_VER__ left in docs/sw.js')
  const m = sw.match(/PRECACHE_URLS\s*=\s*\[([\s\S]*?)\]/)
  assert.ok(m, 'PRECACHE_URLS array not found in docs/sw.js')
  const urls = [...m[1].matchAll(/'([^']+)'/g)].map((hit) => hit[1])
  assert.ok(urls.length >= 15, `expected full precache list, got ${urls.length}`)
  for (const raw of urls) {
    const clean = raw.split('?')[0].replace(/^\.\//, '')
    if (!clean) continue
    assert.equal(fs.existsSync(path.join(docsDir, clean)), true, `precached file missing from docs/: ${clean}`)
  }
})

test('export_schedule_svg and export_schedule_svg_round emit valid UTF-8 SVG poster', () => {
  const { e, readStr } = createApp()
  const svgAll = readStr(e.export_schedule_svg)
  assert.match(svgAll, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.match(svgAll, /<\/svg>\n?$/)
  assert.match(svgAll, /Tabula — ディベート対戦表/)
  assert.match(svgAll, /全ラウンド/)
  assert.match(svgAll, /Round 1/)
  assert.match(svgAll, /Round 2/)
  assert.match(svgAll, /#0050BC/)
  assert.match(svgAll, /#A83E00/)
  assert.match(svgAll, /M6\.7 20 A28 28 0 0 1 57\.3 20 Z/)
  assert.doesNotMatch(svgAll, /#09090B/)

  const svgR1 = readStr(e.export_schedule_svg_round, 1)
  assert.match(svgR1, /Round 1/)
  assert.doesNotMatch(svgR1, /Round 2/)
})
