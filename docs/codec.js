export function bytesToBase64Url(u8) {
  let bin = ''
  for (let i = 0; i < u8.length; i += 0x8000) {
    bin += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlToBytes(b64u) {
  if (typeof b64u !== 'string' || !b64u || !/^[A-Za-z0-9\-_]+$/.test(b64u)) return null
  let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/')
  while (b64.length % 4) b64 += '='
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function pipeBytes(u8, stream) {
  const writer = stream.writable.getWriter()
  const writePromise = writer.write(u8).then(() => writer.close())
  const reader = stream.readable.getReader()
  const chunks = []
  let total = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    if (value && value.length) {
      chunks.push(value)
      total += value.length
    }
  }
  await writePromise
  const merged = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    merged.set(c, off)
    off += c.length
  }
  return merged
}

export async function encodeSharePayload(jsonStr) {
  const raw = new TextEncoder().encode(jsonStr)
  if (typeof CompressionStream === 'function') {
    try {
      const compressed = await pipeBytes(raw, new CompressionStream('deflate-raw'))
      return 'v1.' + bytesToBase64Url(compressed)
    } catch {}
  }
  return 'v0.' + bytesToBase64Url(raw)
}

export async function decodeSharePayload(token) {
  try {
    if (typeof token !== 'string' || token.length < 4) return null
    if (token.startsWith('v1.')) {
      if (typeof DecompressionStream !== 'function') return null
      const compressed = base64UrlToBytes(token.slice(3))
      if (!compressed) return null
      const raw = await pipeBytes(compressed, new DecompressionStream('deflate-raw'))
      return new TextDecoder().decode(raw)
    }
    if (token.startsWith('v0.')) {
      const raw = base64UrlToBytes(token.slice(3))
      if (!raw) return null
      return new TextDecoder().decode(raw)
    }
    return null
  } catch {
    return null
  }
}
