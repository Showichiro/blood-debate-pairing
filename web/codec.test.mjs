import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bytesToBase64Url,
  base64UrlToBytes,
  encodeSharePayload,
  decodeSharePayload,
} from './codec.js'

test('bytesToBase64Url / base64UrlToBytes handle empty, ASCII, UTF-8, and padding', () => {
  assert.equal(bytesToBase64Url(new Uint8Array([])), '')
  assert.equal(base64UrlToBytes(''), null)

  for (const s of ['a', 'ab', 'abc', 'abcd', '早稲田A vs 慶應A (Aff/Neg)']) {
    const raw = new TextEncoder().encode(s)
    const enc = bytesToBase64Url(raw)
    assert.ok(!/[+/=]/.test(enc), `expected URL-safe base64 without padding, got ${enc}`)
    const dec = base64UrlToBytes(enc)
    assert.deepEqual(dec, raw)
  }
})

test('base64UrlToBytes rejects invalid characters and non-strings', () => {
  assert.equal(base64UrlToBytes(null), null)
  assert.equal(base64UrlToBytes(123), null)
  assert.equal(base64UrlToBytes('bad+token'), null)
  assert.equal(base64UrlToBytes('bad/token'), null)
  assert.equal(base64UrlToBytes('bad!token'), null)
})

test('encodeSharePayload / decodeSharePayload round-trip rich Japanese tournament JSON', async () => {
  const payload = JSON.stringify({
    is_sample: false,
    judges_per_match: 5,
    teams: [
      { name: '早稲田A', aff: '早稲田', active: true },
      { name: '慶應A', aff: '慶應', active: true },
      { name: '東大A', aff: '東大', active: true },
      { name: '上智A', aff: '上智', active: true },
    ],
    judges: Array.from({ length: 10 }, (_, i) => ({
      name: `審判${i + 1}`,
      aff: i < 2 ? '早稲田' : '',
      active: true,
      min_r: 1,
      max_r: 9,
    })),
    history: [
      {
        label: '12/20 練習会',
        active: true,
        pairs: [{ aff: '早稲田A', neg: '慶應A' }],
      },
    ],
  })

  const token = await encodeSharePayload(payload)
  assert.ok(token.startsWith('v1.') || token.startsWith('v0.'))
  const decoded = await decodeSharePayload(token)
  assert.equal(decoded, payload)

  if (token.startsWith('v1.')) {
    const rawLen = bytesToBase64Url(new TextEncoder().encode(payload)).length
    assert.ok(token.length < rawLen, `expected v1 compressed (${token.length}) < raw base64 (${rawLen})`)
  }
})

test('decodeSharePayload supports v0 uncompressed tokens and rejects malformed inputs', async () => {
  const sample = JSON.stringify({ ok: true, name: 'テスト大会' })
  const v0 = 'v0.' + bytesToBase64Url(new TextEncoder().encode(sample))
  assert.equal(await decodeSharePayload(v0), sample)

  for (const bad of ['', 'v1.', 'v0.', 'v2.abc', 'v1.!!!', 'v1.not-valid-deflate']) {
    assert.equal(await decodeSharePayload(bad), null)
  }
})
