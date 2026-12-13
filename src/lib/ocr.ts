/** Lightweight glyph matching for chart digits and the decrease letter V. */

export type Glyph = {
  text: string
  bits: Uint8Array
  w: number
  h: number
}

const cache = new Map<string, Glyph[]>()

export function glyphsFor(texts: string[], px = 28): Glyph[] {
  const key = `${px}:${texts.join('|')}`
  const hit = cache.get(key)
  if (hit) return hit
  const made = texts.map((text) => renderGlyph(text, px)).filter((g): g is Glyph => g !== null)
  cache.set(key, made)
  return made
}

function renderGlyph(text: string, px: number): Glyph | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  const pad = 4
  canvas.width = Math.max(16, px * Math.max(1, text.length) + pad * 2)
  canvas.height = px + pad * 2
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#000'
  ctx.font = `700 ${px}px "Nunito Sans", "Segoe UI", sans-serif`
  ctx.textBaseline = 'top'
  ctx.fillText(text, pad, pad)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return cropInk(text, img.data, canvas.width, canvas.height)
}

function cropInk(text: string, data: Uint8ClampedArray, w: number, h: number): Glyph | null {
  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4] > 140) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < minX) return null
  const gw = maxX - minX + 1
  const gh = maxY - minY + 1
  const bits = new Uint8Array(gw * gh)
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      bits[y * gw + x] = data[((minY + y) * w + (minX + x)) * 4] < 140 ? 1 : 0
    }
  }
  return { text, bits, w: gw, h: gh }
}

export function matchGlyph(
  bits: Uint8Array,
  w: number,
  h: number,
  templates: Glyph[],
): { text: string; score: number } | null {
  if (w < 2 || h < 3 || !templates.length) return null
  let best: { text: string; score: number } | null = null
  for (const t of templates) {
    const score = similarity(bits, w, h, t)
    if (!best || score > best.score) best = { text: t.text, score }
  }
  return best
}

function similarity(bits: Uint8Array, w: number, h: number, t: Glyph): number {
  const tw = 16
  const th = 20
  const a = resizeBits(bits, w, h, tw, th)
  const b = resizeBits(t.bits, t.w, t.h, tw, th)
  let inter = 0
  let uni = 0
  let same = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] || b[i]) uni++
    if (a[i] && b[i]) inter++
    if (a[i] === b[i]) same++
  }
  const iou = uni ? inter / uni : 0
  return iou * 0.7 + (same / a.length) * 0.3
}

function resizeBits(src: Uint8Array, w: number, h: number, tw: number, th: number): Uint8Array {
  const out = new Uint8Array(tw * th)
  for (let y = 0; y < th; y++) {
    const sy = Math.min(h - 1, Math.floor(((y + 0.5) * h) / th))
    for (let x = 0; x < tw; x++) {
      const sx = Math.min(w - 1, Math.floor(((x + 0.5) * w) / tw))
      out[y * tw + x] = src[sy * w + sx]
    }
  }
  return out
}

export function inkBounds(
  bits: Uint8Array,
  w: number,
  h: number,
): { x: number; y: number; w: number; h: number; count: number } | null {
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  let count = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!bits[y * w + x]) continue
      count++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (count < 4 || maxX < 0) return null
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, count }
}

export function cropBits(bits: Uint8Array, w: number, box: { x: number; y: number; w: number; h: number }): {
  bits: Uint8Array
  w: number
  h: number
} {
  const out = new Uint8Array(box.w * box.h)
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      out[y * box.w + x] = bits[(box.y + y) * w + box.x + x]
    }
  }
  return { bits: out, w: box.w, h: box.h }
}

/** Split a wide ink blob into 1–2 digit glyphs using a vertical valley. */
export function splitDigits(bits: Uint8Array, w: number, h: number): { bits: Uint8Array; w: number; h: number }[] {
  if (w < h * 0.85) return [{ bits, w, h }]
  const cols = new Float32Array(w)
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let y = 0; y < h; y++) s += bits[y * w + x]
    cols[x] = s
  }
  let best = -1
  let bestVal = Infinity
  const from = Math.max(1, Math.floor(w * 0.28))
  const to = Math.min(w - 2, Math.ceil(w * 0.72))
  for (let x = from; x <= to; x++) {
    if (cols[x] < bestVal) {
      bestVal = cols[x]
      best = x
    }
  }
  if (best < 0 || bestVal > h * 0.35) return [{ bits, w, h }]
  const left = cropBits(bits, w, { x: 0, y: 0, w: best, h })
  const right = cropBits(bits, w, { x: best, y: 0, w: w - best, h })
  const lb = inkBounds(left.bits, left.w, left.h)
  const rb = inkBounds(right.bits, right.w, right.h)
  const parts: { bits: Uint8Array; w: number; h: number }[] = []
  if (lb) parts.push(cropBits(left.bits, left.w, lb))
  if (rb) parts.push(cropBits(right.bits, right.w, rb))
  return parts.length ? parts : [{ bits, w, h }]
}
