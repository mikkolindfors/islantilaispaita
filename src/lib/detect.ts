import { clusterColors, dist, luminance, rgbToHex, type Rgb } from './color'
import { cropBits, glyphsFor, inkBounds, matchGlyph, splitDigits } from './ocr'

export type DetectedGrid = {
  cols: number
  rows: number
  cells: string[]
  empty: boolean[]
  outside: boolean[]
  marks: string[]
  rowLabels: string[]
  colLabels: string[]
}

export type DetectResult = {
  grids: DetectedGrid[]
  warnings: string[]
}

type Box = {
  x: number
  y: number
  w: number
  h: number
  px: number
  py: number
}

const MAX_SIDE = 1400

export async function fileToImageData(file: File): Promise<ImageData> {
  const bitmap = await decodeFile(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    bitmap.close()
    throw new Error('Canvas ei ole käytettävissä.')
  }
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return ctx.getImageData(0, 0, w, h)
}

async function decodeFile(file: File): Promise<ImageBitmap> {
  const name = file.name.toLowerCase()
  const heic = file.type.includes('heic') || file.type.includes('heif') || name.endsWith('.heic') || name.endsWith('.heif')
  try {
    return await createImageBitmap(file)
  } catch {
    if (heic) {
      throw new Error('HEIC-kuvaa ei voitu avata tässä selaimessa. Tallenna kuva JPG- tai PNG-muotoon ja yritä uudelleen.')
    }
    throw new Error('Kuvaa ei voitu avata. Käytä JPG- tai PNG-kuvaa.')
  }
}

export function detectCharts(image: ImageData): DetectResult {
  const { width: w, height: h, data } = image
  const gray = toGray(data, w, h)
  const binary = adaptiveDark(gray, w, h)
  const hor = morphOpen(binary, w, h, Math.max(9, Math.round(w / 55)), 1)
  const ver = morphOpen(binary, w, h, 1, Math.max(9, Math.round(h / 55)))
  const boxes = findBoxes(gray, hor, ver, w, h)
  const grids: DetectedGrid[] = []
  const warnings: string[] = []

  for (const box of boxes) {
    const grid = extractGrid(data, w, h, hor, ver, box)
    if (grid && grid.cols >= 3 && grid.rows >= 3) grids.push(trimOutsideMargins(grid))
  }

  if (grids.length === 0) {
    warnings.push('Kuvasta ei löytynyt ruudukkoa. Kokeile suorempaa ja tarkempaa kuvaa kaavioista.')
  }

  return { grids: trimSharedRows(grids.filter((grid) => grid.cols >= 3 && grid.rows >= 3)), warnings }
}

function toGray(data: Uint8ClampedArray, w: number, h: number): Float32Array {
  const gray = new Float32Array(w * h)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]
  }
  return gray
}

function adaptiveDark(gray: Float32Array, w: number, h: number): Uint8Array {
  const integral = new Float64Array((w + 1) * (h + 1))
  for (let y = 1; y <= h; y++) {
    let row = 0
    for (let x = 1; x <= w; x++) {
      row += gray[(y - 1) * w + (x - 1)]
      integral[y * (w + 1) + x] = integral[(y - 1) * (w + 1) + x] + row
    }
  }
  const radius = 7
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(h - 1, y + radius)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(w - 1, x + radius)
      const area = (x1 - x0 + 1) * (y1 - y0 + 1)
      const sum =
        integral[(y1 + 1) * (w + 1) + (x1 + 1)] -
        integral[y0 * (w + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (w + 1) + x0] +
        integral[y0 * (w + 1) + x0]
      const mean = sum / area
      out[y * w + x] = gray[y * w + x] < mean - 7 ? 1 : 0
    }
  }
  return out
}

function morphOpen(src: Uint8Array, w: number, h: number, kw: number, kh: number): Uint8Array {
  return dilate(erode(src, w, h, kw, kh), w, h, kw, kh)
}

function erode(src: Uint8Array, w: number, h: number, kw: number, kh: number): Uint8Array {
  const out = new Uint8Array(w * h)
  const rx = Math.floor(kw / 2)
  const ry = Math.floor(kh / 2)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let ok = 1
      for (let yy = y - ry; yy <= y + ry && ok; yy++) {
        if (yy < 0 || yy >= h) {
          ok = 0
          break
        }
        for (let xx = x - rx; xx <= x + rx; xx++) {
          if (xx < 0 || xx >= w || src[yy * w + xx] === 0) {
            ok = 0
            break
          }
        }
      }
      out[y * w + x] = ok
    }
  }
  return out
}

function dilate(src: Uint8Array, w: number, h: number, kw: number, kh: number): Uint8Array {
  const out = new Uint8Array(w * h)
  const rx = Math.floor(kw / 2)
  const ry = Math.floor(kh / 2)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!src[y * w + x]) continue
      for (let yy = Math.max(0, y - ry); yy <= Math.min(h - 1, y + ry); yy++) {
        for (let xx = Math.max(0, x - rx); xx <= Math.min(w - 1, x + rx); xx++) {
          out[yy * w + xx] = 1
        }
      }
    }
  }
  return out
}

function periodHi(span: number): number {
  return Math.max(36, Math.min(96, Math.round(span / 4.2)))
}

function findBoxes(_gray: Float32Array, hor: Uint8Array, ver: Uint8Array, w: number, h: number): Box[] {
  const inter = new Uint8Array(w * h)
  const horD = dilate(hor, w, h, 3, 3)
  const verD = dilate(ver, w, h, 3, 3)
  for (let i = 0; i < inter.length; i++) inter[i] = horD[i] && verD[i] ? 1 : 0

  const dens = boxBlur(inter, w, h, 8)
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < mask.length; i++) mask[i] = dens[i] > 0.022 ? 1 : 0
  const closed = dilate(erode(dilate(mask, w, h, 13, 13), w, h, 13, 13), w, h, 5, 5)

  const comps = components(closed, w, h)
  const full = { x: 0, y: 0, w, h, px: 12, py: 12 }
  const roughX = estimatePeriod(project(ver, w, full, 'x'), 6, periodHi(w))
  const roughY = estimatePeriod(project(hor, w, full, 'y'), 6, periodHi(h))
  const rough = Math.max(roughX?.period ?? 0, roughY?.period ?? 0)
  const merged = mergeNearby(mergeOverlapping(comps), rough)
  const scored: Box[] = []
  for (const c of merged) {
    if (c.w < 40 || c.h < 40 || c.w * c.h < 2000) continue
    const pad = 8
    const x = Math.max(0, c.x - pad)
    const y = Math.max(0, c.y - pad)
    const x2 = Math.min(w, c.x + c.w + pad)
    const y2 = Math.min(h, c.y + c.h + pad)
    const box = { x, y, w: x2 - x, h: y2 - y, px: 12, py: 12 }
    const px = estimatePeriod(project(ver, w, box, 'x'), 6, periodHi(Math.max(box.w, box.h)))
    const py = estimatePeriod(project(hor, w, box, 'y'), 6, periodHi(Math.max(box.w, box.h)))
    if (!px || !py) continue
    if (px.score < 0.12 || py.score < 0.12) continue
    const line = lineFraction(hor, ver, w, box)
    if (line < 0.012) continue
    scored.push(tightenBox({ ...box, px: px.period, py: py.period }, hor, ver, w))
  }

  const split: Box[] = []
  for (const box of scored) split.push(...splitGaps(box, dens, ver, hor, w))
  const refreshed = split.map((box) => refreshPeriod(box, hor, ver, w))
  const normalized = normalizePeriods(refreshed)
  normalized.sort((a, b) => (Math.floor(a.y / 24) - Math.floor(b.y / 24)) || a.x - b.x)
  return normalized
}

function refreshPeriod(box: Box, hor: Uint8Array, ver: Uint8Array, w: number): Box {
  const px = estimatePeriod(project(ver, w, box, 'x'), 6, periodHi(Math.max(box.w, box.h)))
  const py = estimatePeriod(project(hor, w, box, 'y'), 6, periodHi(Math.max(box.w, box.h)))
  return {
    ...box,
    px: px?.period ?? box.px,
    py: py?.period ?? box.py,
  }
}

function mergeNearby(boxes: Comp[], roughPeriod = 0): Comp[] {
  const gapLimit = Math.max(mergeGapLimit(boxes), roughPeriod ? Math.round(roughPeriod * 0.72) : 22)
  let current = boxes.map((b) => ({ ...b }))
  let changed = true
  while (changed) {
    changed = false
    const used = current.map(() => false)
    const next: Comp[] = []
    for (let i = 0; i < current.length; i++) {
      if (used[i]) continue
      let a = { ...current[i] }
      for (let j = i + 1; j < current.length; j++) {
        if (used[j]) continue
        const b = current[j]
        const gapX = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w))
        const gapY = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h))
        const xo = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
        const yo = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
        const closeVertical = gapY <= gapLimit && xo > 0.45 * Math.min(a.w, b.w)
        const closeHorizontal = gapX <= gapLimit && yo > 0.45 * Math.min(a.h, b.h)
        if (!closeVertical && !closeHorizontal) continue
        const x = Math.min(a.x, b.x)
        const y = Math.min(a.y, b.y)
        a = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
        used[j] = true
        changed = true
      }
      used[i] = true
      next.push(a)
    }
    current = next
  }
  return current
}

function tightenBox(box: Box, hor: Uint8Array, ver: Uint8Array, imgW: number): Box {
  const cols = project(ver, imgW, box, 'x')
  const rows = project(hor, imgW, box, 'y')
  const trim = (sig: Float32Array, minKeep: number) => {
    const thr = Math.max(1.2, percentile(sig, 0.42) * 0.55)
    let a = 0
    let b = sig.length - 1
    while (a < b - minKeep && sig[a] < thr) a++
    while (b > a + minKeep && sig[b] < thr) b--
    return [a, b] as const
  }
  const [x0, x1] = trim(cols, Math.max(24, Math.round(box.px * 2.4)))
  const [y0, y1] = trim(rows, Math.max(24, Math.round(box.py * 2.4)))
  if (x1 - x0 < 28 || y1 - y0 < 28) return box
  return { ...box, x: box.x + x0, y: box.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

function mergeGapLimit(boxes: Comp[]): number {
  if (boxes.length < 3) return 22
  const nn: number[] = []
  for (let i = 0; i < boxes.length; i++) {
    const ax = boxes[i].x + boxes[i].w / 2
    const ay = boxes[i].y + boxes[i].h / 2
    let best = Infinity
    for (let j = 0; j < boxes.length; j++) {
      if (i === j) continue
      const bx = boxes[j].x + boxes[j].w / 2
      const by = boxes[j].y + boxes[j].h / 2
      const d = Math.hypot(ax - bx, ay - by)
      if (d < best) best = d
    }
    if (Number.isFinite(best) && best < 160) nn.push(best)
  }
  if (!nn.length) return 22
  nn.sort((a, b) => a - b)
  const med = nn[Math.floor(nn.length / 2)]
  return Math.max(22, Math.min(64, Math.round(med * 0.62)))
}

function normalizePeriods(boxes: Box[]): Box[] {
  if (boxes.length < 2) return boxes
  const pys = boxes.map((b) => b.py).filter((p) => p >= 10).sort((a, b) => a - b)
  const pxs = boxes.map((b) => b.px).filter((p) => p >= 10).sort((a, b) => a - b)
  const medY = pys.length ? pys[Math.floor(pys.length / 2)] : 0
  const medX = pxs.length ? pxs[Math.floor(pxs.length / 2)] : 0
  return boxes.map((box) => ({
    ...box,
    py: medY && box.py < medY * 0.72 ? medY : box.py,
    px: medX && box.px < medX * 0.72 ? medX : box.px,
  }))
}

function boxBlur(src: Uint8Array, w: number, h: number, r: number): Float32Array {
  const integ = new Float64Array((w + 1) * (h + 1))
  for (let y = 1; y <= h; y++) {
    let row = 0
    for (let x = 1; x <= w; x++) {
      row += src[(y - 1) * w + (x - 1)]
      integ[y * (w + 1) + x] = integ[(y - 1) * (w + 1) + x] + row
    }
  }
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r)
    const y1 = Math.min(h - 1, y + r)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(w - 1, x + r)
      const area = (x1 - x0 + 1) * (y1 - y0 + 1)
      const sum =
        integ[(y1 + 1) * (w + 1) + (x1 + 1)] -
        integ[y0 * (w + 1) + (x1 + 1)] -
        integ[(y1 + 1) * (w + 1) + x0] +
        integ[y0 * (w + 1) + x0]
      out[y * w + x] = sum / area
    }
  }
  return out
}

type Comp = { x: number; y: number; w: number; h: number }

function components(mask: Uint8Array, w: number, h: number): Comp[] {
  const seen = new Uint8Array(w * h)
  const out: Comp[] = []
  const stack: number[] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue
    let minX = w
    let minY = h
    let maxX = 0
    let maxY = 0
    let area = 0
    stack.push(i)
    seen[i] = 1
    while (stack.length) {
      const cur = stack.pop()!
      const x = cur % w
      const y = (cur / w) | 0
      area++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      const neigh = [cur - 1, cur + 1, cur - w, cur + w]
      for (const n of neigh) {
        if (n < 0 || n >= mask.length || seen[n] || !mask[n]) continue
        const nx = n % w
        if (Math.abs(nx - x) + Math.abs(((n / w) | 0) - y) !== 1) continue
        seen[n] = 1
        stack.push(n)
      }
    }
    if (area >= 400) out.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 })
  }
  return out
}

function mergeOverlapping(boxes: Comp[]): Comp[] {
  let current = boxes.map((b) => ({ ...b }))
  let changed = true
  while (changed) {
    changed = false
    const used = current.map(() => false)
    const next: Comp[] = []
    for (let i = 0; i < current.length; i++) {
      if (used[i]) continue
      let a = { ...current[i] }
      for (let j = i + 1; j < current.length; j++) {
        if (used[j]) continue
        const b = current[j]
        const xo = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
        const yo = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
        const overlap =
          (xo > 0.35 * Math.min(a.w, b.w) && yo > 0.2 * Math.min(a.h, b.h)) ||
          (yo > 0.35 * Math.min(a.h, b.h) && xo > 0.2 * Math.min(a.w, b.w))
        if (!overlap) continue
        const x = Math.min(a.x, b.x)
        const y = Math.min(a.y, b.y)
        a = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
        used[j] = true
        changed = true
      }
      used[i] = true
      next.push(a)
    }
    current = next
  }
  return current
}

function project(mask: Uint8Array, w: number, box: Box, axis: 'x' | 'y'): Float32Array {
  if (axis === 'x') {
    const proj = new Float32Array(box.w)
    for (let x = 0; x < box.w; x++) {
      let s = 0
      for (let y = 0; y < box.h; y++) s += mask[(box.y + y) * w + (box.x + x)]
      proj[x] = s
    }
    return smooth(proj)
  }
  const proj = new Float32Array(box.h)
  for (let y = 0; y < box.h; y++) {
    let s = 0
    const row = (box.y + y) * w
    for (let x = 0; x < box.w; x++) s += mask[row + box.x + x]
    proj[y] = s
  }
  return smooth(proj)
}

function smooth(sig: Float32Array): Float32Array {
  const out = new Float32Array(sig.length)
  for (let i = 0; i < sig.length; i++) {
    const a = sig[Math.max(0, i - 1)]
    const b = sig[i]
    const c = sig[Math.min(sig.length - 1, i + 1)]
    out[i] = (a + b + c) / 3
  }
  return out
}

function estimatePeriod(sig: Float32Array, lo: number, hi: number): { period: number; score: number } | null {
  if (sig.length < lo * 3) return null
  const peaks = nmsPeaks(sig, Math.max(4, Math.floor(lo * 0.6)), percentile(sig, 0.45))
  const diffs: number[] = []
  for (let i = 1; i < peaks.length; i++) {
    const d = peaks[i] - peaks[i - 1]
    if (d >= lo && d <= hi) diffs.push(d)
  }
  const ac = autocorrPeriod(sig, lo, hi)
  if (diffs.length >= 3) {
    diffs.sort((a, b) => a - b)
    const med = diffs[Math.floor(diffs.length / 2)]
    if (ac && Math.abs(med - ac.period) <= 2) return { period: Math.round((med + ac.period) / 2), score: Math.max(ac.score, 0.3) }
    if (ac && Math.abs(med - 2 * ac.period) <= 2) return { period: med, score: Math.max(ac.score, 0.28) }
    return { period: med, score: 0.34 }
  }
  return ac
}

function autocorrPeriod(sig: Float32Array, lo: number, hi: number): { period: number; score: number } | null {
  const n = sig.length
  let mean = 0
  for (let i = 0; i < n; i++) mean += sig[i]
  mean /= n
  const centered = new Float32Array(n)
  let energy = 0
  for (let i = 0; i < n; i++) {
    centered[i] = sig[i] - mean
    energy += centered[i] * centered[i]
  }
  if (energy < 1e-3) return null
  const maxP = Math.min(hi, n - 2)
  let bestP = lo
  let best = -1
  const scores: number[] = []
  for (let p = lo; p <= maxP; p++) {
    let s = 0
    for (let i = 0; i < n - p; i++) s += centered[i] * centered[i + p]
    const norm = s / energy
    scores[p] = norm
    if (norm > best) {
      best = norm
      bestP = p
    }
  }
  if (best < 0.08) return null
  // Prefer the stitch period when the strongest lag is a half-cell edge.
  if (bestP * 2 <= maxP) {
    const doubled = bestP * 2
    const doubledScore = scores[doubled] ?? 0
    if (doubledScore >= Math.max(0.14, best * 0.42)) {
      bestP = doubled
      best = doubledScore
    }
  }
  return { period: bestP, score: best }
}

function nmsPeaks(sig: Float32Array, minDist: number, thresh: number): number[] {
  const peaks: number[] = []
  for (let i = 1; i < sig.length - 1; i++) {
    if (sig[i] >= sig[i - 1] && sig[i] > sig[i + 1] && sig[i] >= thresh) {
      if (!peaks.length || i - peaks[peaks.length - 1] >= minDist) peaks.push(i)
      else if (sig[i] > sig[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i
    }
  }
  return peaks
}

function percentile(sig: Float32Array, p: number): number {
  const copy = Array.from(sig).sort((a, b) => a - b)
  if (!copy.length) return 0
  return copy[Math.min(copy.length - 1, Math.floor(p * (copy.length - 1)))]
}

function lineFraction(hor: Uint8Array, ver: Uint8Array, w: number, box: Box): number {
  let s = 0
  const n = box.w * box.h
  for (let y = 0; y < box.h; y++) {
    const row = (box.y + y) * w
    for (let x = 0; x < box.w; x++) s += hor[row + box.x + x] + ver[row + box.x + x]
  }
  return s / (2 * Math.max(1, n))
}

function splitGaps(box: Box, dens: Float32Array, ver: Uint8Array, hor: Uint8Array, w: number): Box[] {
  const row = new Float32Array(box.h)
  const rowVer = new Float32Array(box.h)
  for (let y = 0; y < box.h; y++) {
    let d = 0
    let v = 0
    const src = (box.y + y) * w
    for (let x = 0; x < box.w; x++) {
      d += dens[src + box.x + x]
      v += ver[src + box.x + x]
    }
    row[y] = d / box.w
    rowVer[y] = v / box.w
  }
  const ySpans = gapSpans(row, rowVer, box.py, box.h)
  const pieces: Box[] = []
  for (const [a, b] of ySpans) {
    if (b - a < Math.max(28, box.py * 2.2)) continue
    pieces.push({ ...box, y: box.y + a, h: b - a })
  }
  const source = pieces.length ? pieces : [box]
  const out: Box[] = []
  for (const piece of source) {
    const col = new Float32Array(piece.w)
    const colHor = new Float32Array(piece.w)
    for (let x = 0; x < piece.w; x++) {
      let d = 0
      let hv = 0
      for (let y = 0; y < piece.h; y++) {
        const idx = (piece.y + y) * w + piece.x + x
        d += dens[idx]
        hv += hor[idx]
      }
      col[x] = d / piece.h
      colHor[x] = hv / piece.h
    }
    const xSpans = gapSpans(col, colHor, piece.px, piece.w)
    if (xSpans.length <= 1) {
      out.push(piece)
      continue
    }
    for (const [a, b] of xSpans) {
      if (b - a >= Math.max(28, piece.px * 2.2)) out.push({ ...piece, x: piece.x + a, w: b - a })
    }
  }
  const piecesOut = out.length ? out : [box]
  if (piecesOut.length === 1 && piecesOut[0].x === box.x && piecesOut[0].y === box.y && piecesOut[0].w === box.w && piecesOut[0].h === box.h) {
    return piecesOut
  }
  const nested: Box[] = []
  for (const piece of piecesOut) nested.push(...splitGaps(piece, dens, ver, hor, w))
  return nested.length ? nested : piecesOut
}

function gapSpans(density: Float32Array, structure: Float32Array, period: number, length: number): [number, number][] {
  const med = percentile(density, 0.5)
  const thr = Math.max(0.008, med * 0.28)
  const structThr = Math.max(0.02, percentile(structure, 0.5) * 0.35)
  const minGap = Math.max(16, Math.round(period * 1.6))
  const minSide = Math.max(28, Math.round(period * 2.2))
  const gaps: [number, number][] = []
  let i = 0
  while (i < length) {
    if (density[i] >= thr || structure[i] >= structThr) {
      i++
      continue
    }
    let j = i
    while (j < length && density[j] < thr && structure[j] < structThr) j++
    if (j - i >= minGap && i >= minSide && length - j >= minSide) gaps.push([i, j])
    i = j
  }
  const spans: [number, number][] = []
  let start = 0
  for (const [a, b] of gaps) {
    spans.push([start, a])
    start = b
  }
  spans.push([start, length])
  return spans
}

function extractGrid(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  hor: Uint8Array,
  ver: Uint8Array,
  box: Box,
): DetectedGrid | null {
  const vx = alignedLines(project(ver, imgW, box, 'x'), box.px, box.w)
  const hy = alignedLines(project(hor, imgW, box, 'y'), box.py, box.h)
  if (vx.length < 4 || hy.length < 4) return null
  const cols = vx.length - 1
  const rows = hy.length - 1
  if (cols < 3 || rows < 3 || cols > 80 || rows > 120) return null

  const samples: Rgb[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      samples.push(sampleCell(data, imgW, box, vx[c], vx[c + 1], hy[r], hy[r + 1]))
    }
  }
  const trimmed = trimNarrowEdges(vx, samples, cols, rows)
  const paper = estimatePaper(data, imgW, imgH, box)
  const gutted = dropNumberGutters(
    data,
    imgW,
    imgH,
    hor,
    ver,
    box,
    trimmed.lines,
    hy,
    trimmed.samples,
    trimmed.cols,
    rows,
    paper,
  )
  if (gutted.cols < 3 || gutted.rows < 3) return null
  const clustered = compactPalette(clusterColors(gutted.samples, 34), gutted.samples)
  const cells = clustered.indexOf.map((idx) => rgbToHex(clustered.colors[idx] ?? gutted.samples[0]))
  const annotated = annotateGrid(
    data,
    imgW,
    imgH,
    hor,
    ver,
    box,
    gutted.vx,
    gutted.hy,
    gutted.cols,
    gutted.rows,
    cells,
    gutted.samples,
    paper,
  )
  return {
    cols: gutted.cols,
    rows: gutted.rows,
    cells,
    ...annotated,
  }
}

function dropNumberGutters(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  hor: Uint8Array,
  ver: Uint8Array,
  box: Box,
  vx: number[],
  hy: number[],
  samples: Rgb[],
  cols: number,
  rows: number,
  paper: Rgb,
): { vx: number[]; hy: number[]; samples: Rgb[]; cols: number; rows: number } {
  let linesX = [...vx]
  let linesY = [...hy]
  let cells = samples
  let width = cols
  let height = rows

  const dropCol = (atStart: boolean) => {
    if (width < 4) return false
    let hits = 0
    let framed = 0
    for (let r = 0; r < height; r++) {
      const c = atStart ? 0 : width - 1
      const coverage = frameCoverage(hor, ver, imgW, box, linesX[c], linesX[c + 1], linesY[r], linesY[r + 1])
      if (coverage >= 0.1) framed++
      if (looksLikeNumberCell(data, imgW, imgH, box, linesX[c], linesX[c + 1], linesY[r], linesY[r + 1], paper, coverage)) hits++
    }
    let cov = 0
    let paperish = 0
    for (let r = 0; r < height; r++) {
      const c = atStart ? 0 : width - 1
      cov += frameCoverage(hor, ver, imgW, box, linesX[c], linesX[c + 1], linesY[r], linesY[r + 1])
      if (isEmptyFill(cells[r * width + c], paper)) paperish++
    }
    const meanCov = cov / height
    let neighborCov = 0
    const neighbor = atStart ? 1 : width - 2
    for (let r = 0; r < height; r++) {
      neighborCov += frameCoverage(hor, ver, imgW, box, linesX[neighbor], linesX[neighbor + 1], linesY[r], linesY[r + 1])
    }
    neighborCov /= height
    let colored = 0
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        if ((atStart && c === 0) || (!atStart && c === width - 1)) continue
        if (!isEmptyFill(cells[r * width + c], paper)) colored++
      }
    }
    let digitish = 0
    let light = 0
    for (let r = 0; r < height; r++) {
      const c = atStart ? 0 : width - 1
      const sample = cells[r * width + c]
      if (chromaOf(sample) < 28 && luminance(sample) > 150) light++
      if (paperInkLooksLikeDigit(data, imgW, Math.round(box.x + linesX[c] + 1), Math.round(box.y + linesY[r] + 1), Math.round(box.x + linesX[c + 1] - 1), Math.round(box.y + linesY[r + 1] - 1), paper)) {
        digitish++
      }
    }
    const numberStrip =
      (paperish >= Math.ceil(height * 0.75) &&
        meanCov < 0.56 &&
        meanCov < neighborCov * 0.72 &&
        colored >= Math.max(3, Math.ceil(height * (width - 1) * 0.25))) ||
      (hits >= Math.max(3, Math.ceil(height * 0.45)) && paperish >= Math.ceil(height * 0.5)) ||
      (digitish >= Math.max(3, Math.ceil(height * 0.45)) && light >= Math.ceil(height * 0.6))
    if (!numberStrip) {
      if (framed >= Math.ceil(height * 0.55)) return false
      if (hits < Math.max(2, Math.ceil(height * 0.4))) return false
    }
    const next: Rgb[] = []
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        if (atStart && c === 0) continue
        if (!atStart && c === width - 1) continue
        next.push(cells[r * width + c])
      }
    }
    cells = next
    width -= 1
    linesX = atStart ? linesX.slice(1) : linesX.slice(0, -1)
    return true
  }

  const dropRow = (atStart: boolean) => {
    if (height < 4) return false
    let hits = 0
    let framed = 0
    const r = atStart ? 0 : height - 1
    for (let c = 0; c < width; c++) {
      const coverage = frameCoverage(hor, ver, imgW, box, linesX[c], linesX[c + 1], linesY[r], linesY[r + 1])
      if (coverage >= 0.1) framed++
      if (looksLikeNumberCell(data, imgW, imgH, box, linesX[c], linesX[c + 1], linesY[r], linesY[r + 1], paper, coverage)) hits++
    }
    let cov = 0
    let paperish = 0
    let digitish = 0
    let light = 0
    for (let c = 0; c < width; c++) {
      cov += frameCoverage(hor, ver, imgW, box, linesX[c], linesX[c + 1], linesY[r], linesY[r + 1])
      if (isEmptyFill(cells[r * width + c], paper)) paperish++
      const sample = cells[r * width + c]
      if (chromaOf(sample) < 28 && luminance(sample) > 150) light++
      if (
        paperInkLooksLikeDigit(
          data,
          imgW,
          Math.round(box.x + linesX[c] + 1),
          Math.round(box.y + linesY[r] + 1),
          Math.round(box.x + linesX[c + 1] - 1),
          Math.round(box.y + linesY[r + 1] - 1),
          paper,
        )
      ) {
        digitish++
      }
    }
    const meanCov = cov / width
    let neighborCov = 0
    const neighbor = atStart ? 1 : height - 2
    for (let c = 0; c < width; c++) {
      neighborCov += frameCoverage(hor, ver, imgW, box, linesX[c], linesX[c + 1], linesY[neighbor], linesY[neighbor + 1])
    }
    neighborCov /= width
    let colored = 0
    for (let rr = 0; rr < height; rr++) {
      if (rr === r) continue
      for (let c = 0; c < width; c++) {
        if (!isEmptyFill(cells[rr * width + c], paper)) colored++
      }
    }
    const numberStrip =
      (paperish >= Math.ceil(width * 0.75) &&
        meanCov < 0.5 &&
        meanCov < neighborCov * 0.72 &&
        colored >= Math.max(3, Math.ceil((height - 1) * width * 0.25))) ||
      (hits >= Math.max(3, Math.ceil(width * 0.4)) && paperish >= Math.ceil(width * 0.45)) ||
      (digitish >= Math.max(3, Math.ceil(width * 0.4)) && light >= Math.ceil(width * 0.55))
    if (!numberStrip) {
      if (framed >= Math.ceil(width * 0.55)) return false
      if (hits < Math.max(2, Math.ceil(width * 0.4))) return false
    }
    const next: Rgb[] = []
    for (let rr = 0; rr < height; rr++) {
      if (atStart && rr === 0) continue
      if (!atStart && rr === height - 1) continue
      for (let c = 0; c < width; c++) next.push(cells[rr * width + c])
    }
    cells = next
    height -= 1
    linesY = atStart ? linesY.slice(1) : linesY.slice(0, -1)
    return true
  }

  for (let i = 0; i < 3 && dropCol(false); i++) {
    /* drop repeated number columns on the right */
  }
  for (let i = 0; i < 3 && dropCol(true); i++) {
    /* drop repeated number columns on the left */
  }
  for (let i = 0; i < 3 && dropRow(false); i++) {
    /* drop repeated number rows at the bottom */
  }
  for (let i = 0; i < 3 && dropRow(true); i++) {
    /* drop repeated number rows at the top */
  }
  return { vx: linesX, hy: linesY, samples: cells, cols: width, rows: height }
}

function looksLikeNumberCell(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  box: Box,
  xA: number,
  xB: number,
  yA: number,
  yB: number,
  paper: Rgb,
  coverage: number,
): boolean {
  const sample = sampleCell(data, imgW, box, xA, xB, yA, yB)
  if (!isEmptyFill(sample, paper) && luminance(sample) < 170) return false
  const x1 = Math.max(0, Math.round(box.x + xA + 1))
  const x2 = Math.min(imgW - 1, Math.round(box.x + xB - 1))
  const y1 = Math.max(0, Math.round(box.y + yA + 1))
  const y2 = Math.min(imgH - 1, Math.round(box.y + yB - 1))
  const read = readNumberInRect(data, imgW, imgH, x1, y1, x2, y2, numberGlyphs())
  if (read && read.score >= 0.48 && /^\d{1,2}$/.test(read.text)) return true
  return coverage < 0.1 && paperInkLooksLikeDigit(data, imgW, x1, y1, x2, y2, paper)
}

function paperInkLooksLikeDigit(
  data: Uint8ClampedArray,
  imgW: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  paper: Rgb,
): boolean {
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  if (w < 4 || h < 5) return false
  let ink = 0
  let paperish = 0
  let minX = w
  let maxX = 0
  let minY = h
  let maxY = 0
  const insetX = Math.max(1, Math.round(w * 0.18))
  const insetY = Math.max(1, Math.round(h * 0.15))
  for (let y = insetY; y < h - insetY; y++) {
    for (let x = insetX; x < w - insetX; x++) {
      const p = ((y0 + y) * imgW + (x0 + x)) * 4
      const rgb = { r: data[p], g: data[p + 1], b: data[p + 2] }
      if (isEmptyFill(rgb, paper) || luminance(rgb) > luminance(paper) - 18) paperish++
      if (luminance(rgb) < luminance(paper) - 32) {
        ink++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  const area = Math.max(1, (w - insetX * 2) * (h - insetY * 2))
  if (paperish / area < 0.55) return false
  const frac = ink / area
  if (frac < 0.04 || frac > 0.32) return false
  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  return bh >= h * 0.28 && bw <= w * 0.75
}

function numberGlyphs() {
  const texts: string[] = []
  for (let n = 0; n <= 60; n++) texts.push(String(n))
  return glyphsFor(texts)
}

function trimNarrowEdges(
  vx: number[],
  samples: Rgb[],
  cols: number,
  rows: number,
): { cols: number; rows: number; samples: Rgb[]; lines: number[] } {
  let width = cols
  let cells = samples
  let lines = [...vx]
  const drop = (atStart: boolean) => {
    if (width < 5) return
    const widths = lines.slice(1).map((v, i) => v - lines[i])
    const sorted = [...widths].sort((a, b) => a - b)
    const med = sorted[Math.floor(sorted.length / 2)] || 1
    const edgeWidth = atStart ? widths[0] : widths[widths.length - 1]
    if (edgeWidth >= med * 0.58) return
    const next: Rgb[] = []
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < width; c++) {
        if (atStart && c === 0) continue
        if (!atStart && c === width - 1) continue
        next.push(cells[r * width + c])
      }
    }
    width -= 1
    cells = next
    lines = atStart ? lines.slice(1) : lines.slice(0, -1)
  }
  drop(false)
  drop(true)
  return { cols: width, rows, samples: cells, lines }
}

function alignedLines(sig: Float32Array, period: number, length: number): number[] {
  let lines = linePositions(sig, period)
  const cols = Math.max(1, lines.length - 1)
  const expected = Math.max(1, Math.round(length / Math.max(period, 1)))
  if (period * 2 <= 96 && cols >= expected * 1.45) {
    const wider = linePositions(sig, period * 2)
    if (wider.length >= 4 && wider.length < lines.length) lines = wider
  }
  return snapLattice(lines, sig, period)
}

function snapLattice(lines: number[], sig: Float32Array, period: number): number[] {
  if (lines.length < 4 || period < 4) return lines
  const gaps = lines.slice(1).map((v, i) => v - lines[i])
  const sorted = [...gaps].sort((a, b) => a - b)
  const med = sorted[Math.floor(sorted.length / 2)] || period
  const irregular = gaps.some((gap) => gap > med * 1.28 || gap < med * 0.74)
  if (!irregular) return lines
  const start = lines[0]
  const end = lines[lines.length - 1]
  const count = Math.max(2, Math.round((end - start) / Math.max(med, period * 0.85)))
  if (count < 2 || count > 120) return lines
  const step = (end - start) / count
  if (step < 5) return lines
  const snapped: number[] = []
  const radius = 1
  for (let i = 0; i <= count; i++) {
    const guess = Math.round(start + step * i)
    let best = guess
    let bestScore = -1
    for (let d = -radius; d <= radius; d++) {
      const x = guess + d
      if (x < 0 || x >= sig.length) continue
      const score = sig[x] - Math.abs(d) * 0.15
      if (score > bestScore) {
        bestScore = score
        best = x
      }
    }
    if (!snapped.length || best - snapped[snapped.length - 1] >= Math.max(4, step * 0.55)) snapped.push(best)
  }
  if (snapped.length !== lines.length) return lines
  const nextGaps = snapped.slice(1).map((v, i) => v - snapped[i])
  const nextSorted = [...nextGaps].sort((a, b) => a - b)
  const nextMed = nextSorted[Math.floor(nextSorted.length / 2)] || 1
  const spread = (values: number[], mid: number) =>
    values.reduce((sum, gap) => sum + Math.abs(gap - mid), 0) / values.length
  if (spread(nextGaps, nextMed) >= spread(gaps, med)) return lines
  return snapped
}

function linePositions(sig: Float32Array, period: number): number[] {
  const peaks = nmsPeaks(sig, Math.max(4, Math.round(period * 0.55)), Math.max(1, percentile(sig, 0.42)))
  let lines = regularize(peaks, period)
  lines = dropIrregularEnds(lines)
  if (lines.length < 4) {
    const strong = peaks.length >= 2 ? peaks : extremes(sig)
    if (strong.length >= 2) {
      const start = strong[0]
      const end = strong[strong.length - 1]
      const count = Math.max(2, Math.round((end - start) / period))
      lines = []
      for (let i = 0; i <= count; i++) lines.push(Math.round(start + ((end - start) * i) / count))
    }
  }
  return lines
}

function extremes(sig: Float32Array): number[] {
  const thr = percentile(sig, 0.55)
  let first = -1
  let last = -1
  for (let i = 0; i < sig.length; i++) {
    if (sig[i] >= thr) {
      if (first < 0) first = i
      last = i
    }
  }
  return first < 0 ? [] : [first, last]
}

function regularize(peaks: number[], period: number): number[] {
  if (peaks.length < 2 || period < 4) return peaks
  const kept = [peaks[0]]
  for (let i = 1; i < peaks.length; i++) {
    const pk = peaks[i]
    const d = pk - kept[kept.length - 1]
    if (d < 0.62 * period) continue
    const skips = Math.round(d / period)
    if (skips >= 2 && skips <= 6) {
      const base = kept[kept.length - 1]
      for (let k = 1; k < skips; k++) kept.push(Math.round(base + (k * (pk - base)) / skips))
    }
    kept.push(pk)
  }
  return kept
}

function dropIrregularEnds(lines: number[]): number[] {
  const out = [...lines]
  let changed = true
  while (changed && out.length >= 5) {
    changed = false
    const gaps = out.slice(1).map((v, i) => v - out[i])
    const sorted = [...gaps].sort((a, b) => a - b)
    const med = sorted[Math.floor(sorted.length / 2)] || 1
    if (gaps[gaps.length - 1] > 1.5 * med || gaps[gaps.length - 1] < 0.55 * med) {
      out.pop()
      changed = true
      continue
    }
    if (gaps[0] > 1.5 * med || gaps[0] < 0.55 * med) {
      out.shift()
      changed = true
    }
  }
  return out
}

function sampleCell(
  data: Uint8ClampedArray,
  imgW: number,
  box: Box,
  xA: number,
  xB: number,
  yA: number,
  yB: number,
): Rgb {
  const patches = [
    [0.18, 0.18],
    [0.62, 0.18],
    [0.18, 0.62],
    [0.62, 0.62],
  ]
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  const w = xB - xA
  const h = yB - yA
  for (const [fx, fy] of patches) {
    const x1 = Math.round(box.x + xA + fx * w)
    const y1 = Math.round(box.y + yA + fy * h)
    const x2 = Math.round(box.x + xA + (fx + 0.2) * w)
    const y2 = Math.round(box.y + yA + (fy + 0.2) * h)
    for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
      for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
        const p = (y * imgW + x) * 4
        rs.push(data[p])
        gs.push(data[p + 1])
        bs.push(data[p + 2])
      }
    }
  }
  if (!rs.length) return { r: 230, g: 230, b: 230 }
  return { r: median(rs), g: median(gs), b: median(bs) }
}

function median(values: number[]): number {
  const copy = values.slice().sort((a, b) => a - b)
  return copy[Math.floor(copy.length / 2)] ?? 0
}

function annotateGrid(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  hor: Uint8Array,
  ver: Uint8Array,
  box: Box,
  vx: number[],
  hy: number[],
  cols: number,
  rows: number,
  cells: string[],
  samples: Rgb[],
  paper: Rgb,
): Pick<DetectedGrid, 'empty' | 'outside' | 'marks' | 'rowLabels' | 'colLabels'> {
  const empty = classifyEmpty(samples, cells, paper)
  const outside = new Array<boolean>(cols * rows)
  const marks = new Array<string>(cols * rows).fill('')
  const coverageAt = new Array<number>(cols * rows)

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      const sample = samples[i] ?? paper
      const coverage = frameCoverage(hor, ver, imgW, box, vx[c], vx[c + 1], hy[r], hy[r + 1])
      coverageAt[i] = coverage
      if (coverage >= 0.08) empty[i] = false
      outside[i] = coverage < 0.035 && (empty[i] || isEmptyFill(sample, paper))
      if (outside[i]) empty[i] = true
      if (!outside[i]) {
        marks[i] = detectMark(data, imgW, imgH, box, vx[c], vx[c + 1], hy[r], hy[r + 1], sample)
      }
    }
  }

  markInteriorGaps(empty, outside, samples, paper, coverageAt, cols, rows)

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      if (outside[i]) {
        empty[i] = true
        marks[i] = ''
      }
    }
  }

  const rowLabels = readRowLabels(data, imgW, imgH, box, vx, hy, rows)
  const colLabels = readColLabels(data, imgW, imgH, box, vx, hy, cols)
  void cells
  return { empty, outside, marks, rowLabels, colLabels }
}

function estimatePaper(data: Uint8ClampedArray, imgW: number, imgH: number, box: Box): Rgb {
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  const x0 = Math.max(0, box.x - 10)
  const x1 = Math.min(imgW - 1, box.x + box.w + 10)
  const y0 = Math.max(0, box.y - 10)
  const y1 = Math.min(imgH - 1, box.y + box.h + 18)
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const inside = x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h
      if (inside) continue
      const p = (y * imgW + x) * 4
      const rgb = { r: data[p], g: data[p + 1], b: data[p + 2] }
      if (luminance(rgb) < 90) continue
      rs.push(rgb.r)
      gs.push(rgb.g)
      bs.push(rgb.b)
    }
  }
  if (rs.length < 8) return { r: 236, g: 236, b: 232 }
  return { r: median(rs), g: median(gs), b: median(bs) }
}

function chromaOf(sample: Rgb): number {
  return Math.max(sample.r, sample.g, sample.b) - Math.min(sample.r, sample.g, sample.b)
}

function isEmptyFill(sample: Rgb, paper: Rgb): boolean {
  if (chromaOf(sample) > 46) return false
  if (luminance(sample) < luminance(paper) - 20) return false
  return dist(sample, paper) < 48
}

function classifyEmpty(samples: Rgb[], cells: string[], paper: Rgb): boolean[] {
  const byHex = new Map<string, { lum: number; chroma: number; count: number }>()
  cells.forEach((hex, i) => {
    const sample = samples[i] ?? paper
    const key = hex.toLowerCase()
    const prev = byHex.get(key)
    if (prev) prev.count++
    else byHex.set(key, { lum: luminance(sample), chroma: chromaOf(sample), count: 1 })
  })
  const ranked = [...byHex.entries()].sort((a, b) => b[1].lum - a[1].lum)
  const light = ranked[0]
  const next = ranked[1]
  const lightIsPaper =
    light &&
    light[1].chroma <= 46 &&
    light[1].lum >= luminance(paper) - 24 &&
    (!next || light[1].lum - next[1].lum >= 18)
  return cells.map((hex, i) => {
    const sample = samples[i] ?? paper
    if (lightIsPaper && hex.toLowerCase() === light[0]) return true
    return isEmptyFill(sample, paper) && luminance(sample) >= luminance(paper) - 16
  })
}

function frameCoverage(
  hor: Uint8Array,
  ver: Uint8Array,
  imgW: number,
  box: Box,
  xA: number,
  xB: number,
  yA: number,
  yB: number,
): number {
  const left = lineCoverage(ver, imgW, box.x + xA, box.y + yA, box.y + yB, 'v')
  const right = lineCoverage(ver, imgW, box.x + xB, box.y + yA, box.y + yB, 'v')
  const top = lineCoverage(hor, imgW, box.y + yA, box.x + xA, box.x + xB, 'h')
  const bottom = lineCoverage(hor, imgW, box.y + yB, box.x + xA, box.x + xB, 'h')
  return (left + right + top + bottom) / 4
}

function lineCoverage(
  mask: Uint8Array,
  imgW: number,
  fixed: number,
  a: number,
  b: number,
  axis: 'h' | 'v',
): number {
  const start = Math.round(Math.min(a, b))
  const end = Math.round(Math.max(a, b))
  if (end - start < 2) return 0
  let hit = 0
  let n = 0
  for (let t = start; t <= end; t++) {
    n++
    let found = false
    for (let d = -2; d <= 2 && !found; d++) {
      const x = axis === 'h' ? t : Math.round(fixed) + d
      const y = axis === 'h' ? Math.round(fixed) + d : t
      if (x < 0 || y < 0) continue
      const idx = y * imgW + x
      if (idx >= 0 && idx < mask.length && mask[idx]) found = true
    }
    if (found) hit++
  }
  return n ? hit / n : 0
}

function detectMark(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  box: Box,
  xA: number,
  xB: number,
  yA: number,
  yB: number,
  fill: Rgb,
): string {
  const insetX = Math.max(1, Math.round(0.18 * (xB - xA)))
  const insetY = Math.max(1, Math.round(0.18 * (yB - yA)))
  const x1 = Math.max(0, Math.round(box.x + xA + insetX))
  const x2 = Math.min(imgW - 1, Math.round(box.x + xB - insetX))
  const y1 = Math.max(0, Math.round(box.y + yA + insetY))
  const y2 = Math.min(imgH - 1, Math.round(box.y + yB - insetY))
  const w = x2 - x1 + 1
  const h = y2 - y1 + 1
  if (w < 4 || h < 4) return ''
  const fillLum = luminance(fill)
  const lums: number[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y1 + y) * imgW + (x1 + x)) * 4
      lums.push(0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2])
    }
  }
  const mid = median(lums)
  const lo = percentileNum(lums, 0.12)
  const hi = percentileNum(lums, 0.88)
  const span = Math.max(12, hi - lo)
  const bits = new Uint8Array(w * h)
  let ink = 0
  for (let i = 0; i < lums.length; i++) {
    const lum = lums[i]
    const marked =
      fillLum > 140
        ? lum < mid - Math.max(22, span * 0.28)
        : lum < lo + span * 0.28 || lum > hi - span * 0.12
    if (marked) {
      bits[i] = 1
      ink++
    }
  }
  const frac = ink / (w * h)
  if (frac < 0.022 || frac > 0.4) return ''
  const bounds = inkBounds(bits, w, h)
  if (!bounds || bounds.h < 3 || bounds.w < 3) return ''
  if (bounds.h < h * 0.26 || bounds.w < w * 0.16) return ''
  const crop = cropBits(bits, w, bounds)
  const templates = glyphsFor(['V', 'v'])
  const hit = matchGlyph(crop.bits, crop.w, crop.h, templates)
  if (!hit || hit.score < 0.38 || frac > 0.34) return ''
  if (bounds.w > w * 0.76 || bounds.h > h * 0.82) return ''
  if (hit.text.toUpperCase() === 'V') return 'V'
  return ''
}

function readRowLabels(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  box: Box,
  vx: number[],
  hy: number[],
  rows: number,
): string[] {
  const cellW = median(vx.slice(1).map((v, i) => v - vx[i])) || 12
  const left = readNumberStrip(data, imgW, imgH, {
    x0: Math.max(0, Math.round(box.x + vx[0] - cellW * 3.2)),
    x1: Math.max(0, Math.round(box.x + vx[0] - 1)),
    hy,
    boxY: box.y,
    count: rows,
    axis: 'row',
    prefer: 'maxX',
  })
  const right = readNumberStrip(data, imgW, imgH, {
    x0: Math.min(imgW - 1, Math.round(box.x + vx[vx.length - 1] + 1)),
    x1: Math.min(imgW - 1, Math.round(box.x + vx[vx.length - 1] + cellW * 3.4)),
    hy,
    boxY: box.y,
    count: rows,
    axis: 'row',
    prefer: 'minX',
  })
  const picked = left.score >= right.score ? left : right
  const repaired = repairSequence(picked.labels, rows)
  if (repaired) return repaired
  return fallbackRows(rows)
}

function readColLabels(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  box: Box,
  vx: number[],
  hy: number[],
  cols: number,
): string[] {
  const cellH = median(hy.slice(1).map((v, i) => v - hy[i])) || 12
  const below = readNumberStrip(data, imgW, imgH, {
    y0: Math.min(imgH - 1, Math.round(box.y + hy[hy.length - 1] + 1)),
    y1: Math.min(imgH - 1, Math.round(box.y + hy[hy.length - 1] + cellH * 1.8)),
    vx,
    boxX: box.x,
    count: cols,
    axis: 'col',
    prefer: 'minY',
  })
  const above = readNumberStrip(data, imgW, imgH, {
    y0: Math.max(0, Math.round(box.y + hy[0] - cellH * 1.8)),
    y1: Math.max(0, Math.round(box.y + hy[0] - 1)),
    vx,
    boxX: box.x,
    count: cols,
    axis: 'col',
    prefer: 'maxY',
  })
  const picked = below.score >= above.score ? below : above
  const repaired = repairSequence(picked.labels, cols)
  if (repaired && Math.max(...repaired.map((label) => Number(label))) <= cols + 1) return repaired
  return fallbackCols(cols)
}

type Prefer = 'minX' | 'maxX' | 'minY' | 'maxY'

type StripArgs =
  | { axis: 'row'; x0: number; x1: number; hy: number[]; boxY: number; count: number; prefer: Prefer }
  | { axis: 'col'; y0: number; y1: number; vx: number[]; boxX: number; count: number; prefer: Prefer }

function readNumberStrip(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  args: StripArgs,
): { labels: string[]; score: number } {
  const labels = new Array<string>(args.count).fill('')
  let hits = 0
  let conf = 0
  const digitTemplates = numberGlyphs()
  for (let i = 0; i < args.count; i++) {
    let x0: number
    let x1: number
    let y0: number
    let y1: number
    if (args.axis === 'row') {
      x0 = Math.min(args.x0, args.x1)
      x1 = Math.max(args.x0, args.x1)
      y0 = Math.round(args.boxY + args.hy[i])
      y1 = Math.round(args.boxY + args.hy[i + 1])
    } else {
      y0 = Math.min(args.y0, args.y1)
      y1 = Math.max(args.y0, args.y1)
      x0 = Math.round(args.boxX + args.vx[i])
      x1 = Math.round(args.boxX + args.vx[i + 1])
    }
    const read = readNumberInRect(data, imgW, imgH, x0, y0, x1, y1, digitTemplates, args.prefer)
    if (read) {
      labels[i] = read.text
      hits++
      conf += read.score
    }
  }
  const score = args.count ? hits / args.count * 0.7 + (hits ? conf / hits : 0) * 0.3 : 0
  return { labels, score: hits >= Math.max(2, Math.ceil(args.count * 0.25)) ? score : 0 }
}

function readNumberInRect(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  templates: ReturnType<typeof glyphsFor>,
  prefer?: Prefer,
): { text: string; score: number } | null {
  const xa = Math.max(0, Math.min(x0, x1))
  const xb = Math.min(imgW - 1, Math.max(x0, x1))
  const ya = Math.max(0, Math.min(y0, y1))
  const yb = Math.min(imgH - 1, Math.max(y0, y1))
  const w = xb - xa + 1
  const h = yb - ya + 1
  if (w < 3 || h < 4) return null
  const lums: number[] = []
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const p = (y * imgW + x) * 4
      lums.push(0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2])
    }
  }
  const paper = percentileNum(lums, 0.78)
  const bits = new Uint8Array(w * h)
  const cut = Math.max(16, paper * 0.16)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      bits[y * w + x] = lums[y * w + x] < paper - cut ? 1 : 0
    }
  }
  const bounds = prefer ? nearestInk(bits, w, h, prefer) : inkBounds(bits, w, h)
  if (!bounds) return null
  if (bounds.w > w * 0.95 && bounds.h > h * 0.95) return null
  const crop = cropBits(bits, w, bounds)
  const whole = matchGlyph(crop.bits, crop.w, crop.h, templates)
  if (whole && whole.score >= 0.5 && whole.text.length <= 2) return { text: whole.text, score: whole.score }
  const parts = splitDigits(crop.bits, crop.w, crop.h)
  let text = ''
  let score = 0
  for (const part of parts) {
    const pb = inkBounds(part.bits, part.w, part.h)
    if (!pb) continue
    const glyph = cropBits(part.bits, part.w, pb)
    const hit = matchGlyph(glyph.bits, glyph.w, glyph.h, templates)
    if (!hit || hit.score < 0.44 || hit.text.length > 1) return text ? { text, score: score / Math.max(1, text.length) } : null
    text += hit.text
    score += hit.score
  }
  if (!text || text.length > 3) return null
  return { text, score: score / text.length }
}

function nearestInk(
  bits: Uint8Array,
  w: number,
  h: number,
  prefer: Prefer,
): { x: number; y: number; w: number; h: number; count: number } | null {
  const seen = new Uint8Array(bits.length)
  const comps: { x: number; y: number; w: number; h: number; count: number; rank: number }[] = []
  const stack: number[] = []
  for (let i = 0; i < bits.length; i++) {
    if (!bits[i] || seen[i]) continue
    let minX = w
    let minY = h
    let maxX = 0
    let maxY = 0
    let count = 0
    stack.push(i)
    seen[i] = 1
    while (stack.length) {
      const cur = stack.pop()!
      const x = cur % w
      const y = (cur / w) | 0
      count++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      const neigh = [cur - 1, cur + 1, cur - w, cur + w]
      for (const n of neigh) {
        if (n < 0 || n >= bits.length || seen[n] || !bits[n]) continue
        const nx = n % w
        if (Math.abs(nx - x) + Math.abs(((n / w) | 0) - y) !== 1) continue
        seen[n] = 1
        stack.push(n)
      }
    }
    const bw = maxX - minX + 1
    const bh = maxY - minY + 1
    if (count < 4 || bh < 3 || bw < 2) continue
    if (bh > h * 0.98 && bw > w * 0.9) continue
    const rank =
      prefer === 'minX' ? minX : prefer === 'maxX' ? w - 1 - maxX : prefer === 'minY' ? minY : h - 1 - maxY
    comps.push({ x: minX, y: minY, w: bw, h: bh, count, rank })
  }
  if (!comps.length) return null
  comps.sort((a, b) => a.rank - b.rank || b.count - a.count)
  const seed = comps[0]
  let x0 = seed.x
  let y0 = seed.y
  let x1 = seed.x + seed.w - 1
  let y1 = seed.y + seed.h - 1
  let count = seed.count
  for (const c of comps.slice(1)) {
    const gapX = Math.max(0, Math.max(c.x, x0) - Math.min(c.x + c.w - 1, x1) - 1)
    const overlapY = Math.min(c.y + c.h, y1 + 1) - Math.max(c.y, y0)
    if (gapX <= Math.max(3, seed.h * 0.45) && overlapY > seed.h * 0.35) {
      x0 = Math.min(x0, c.x)
      y0 = Math.min(y0, c.y)
      x1 = Math.max(x1, c.x + c.w - 1)
      y1 = Math.max(y1, c.y + c.h - 1)
      count += c.count
    }
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, count }
}

function percentileNum(values: number[], p: number): number {
  if (!values.length) return 200
  const copy = values.slice().sort((a, b) => a - b)
  return copy[Math.min(copy.length - 1, Math.floor(p * (copy.length - 1)))]
}

function repairSequence(labels: string[], count: number): string[] | null {
  const nums = labels.map((v) => {
    const n = Number(v)
    return Number.isFinite(n) && v !== '' && n >= 0 && n <= 120 ? n : null
  })
  let bestStart = 0
  let bestStep = -1
  let bestHits = 0
  for (const step of [-1, 1]) {
    for (let start = 0; start <= 80; start++) {
      let hits = 0
      for (let i = 0; i < count; i++) {
        const expect = start + step * i
        if (expect < 1 || expect > 99) continue
        if (nums[i] === expect) hits++
      }
      if (hits > bestHits) {
        bestHits = hits
        bestStart = start
        bestStep = step
      }
    }
  }
  if (bestHits < Math.max(2, Math.ceil(count * 0.3))) return null
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    const expect = bestStart + bestStep * i
    if (expect < 1) return null
    out.push(String(expect))
  }
  const maxLabel = Math.max(...out.map((v) => Number(v)))
  if (bestHits < Math.ceil(count * 0.5) && !out.includes('1') && maxLabel <= count + 2) return null
  return out
}

function markInteriorGaps(
  empty: boolean[],
  outside: boolean[],
  samples: Rgb[],
  paper: Rgb,
  coverageAt: number[],
  cols: number,
  rows: number,
) {
  for (let r = 0; r < rows; r++) {
    let filled = 0
    let gaps = 0
    const gapCols: number[] = []
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      const sample = samples[i] ?? paper
      const left = c > 0 ? (samples[i - 1] ?? paper) : sample
      const right = c + 1 < cols ? (samples[i + 1] ?? paper) : sample
      const paperish = isEmptyFill(sample, paper) || (chromaOf(sample) < 28 && luminance(sample) > luminance(paper) - 22)
      const lighterThanNeighbors =
        chromaOf(sample) < 32 &&
        luminance(sample) > 165 &&
        (luminance(sample) > luminance(left) + 26 || luminance(sample) > luminance(right) + 26)
      if ((paperish || lighterThanNeighbors) && (coverageAt[i] ?? 0) < 0.42) {
        gaps++
        gapCols.push(c)
      } else filled++
    }
    if (filled < 2 || gaps < 1 || gaps > Math.ceil(cols * 0.45)) continue
    for (const c of gapCols) {
      const leftPaper = c === 0 || gapCols.includes(c - 1)
      const rightPaper = c === cols - 1 || gapCols.includes(c + 1)
      if (leftPaper && rightPaper) continue
      const i = r * cols + c
      outside[i] = true
      empty[i] = true
    }
  }
}

function trimOutsideMargins(grid: DetectedGrid): DetectedGrid {
  let top = 0
  let bottom = grid.rows
  const rowSparse = (r: number) => {
    let sparse = 0
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c
      if (grid.outside[i] || grid.empty[i]) sparse++
    }
    return sparse >= Math.ceil(grid.cols * 0.72)
  }
  while (bottom - top > 3 && rowSparse(top)) top++
  while (bottom - top > 3 && rowSparse(bottom - 1)) bottom--
  let left = 0
  let right = grid.cols
  const colSparse = (c: number) => {
    let sparse = 0
    for (let r = top; r < bottom; r++) {
      const i = r * grid.cols + c
      if (grid.outside[i] || grid.empty[i]) sparse++
    }
    return sparse >= Math.ceil((bottom - top) * 0.72)
  }
  while (right - left > 3 && colSparse(left)) left++
  while (right - left > 3 && colSparse(right - 1)) right--
  if (top === 0 && bottom === grid.rows && left === 0 && right === grid.cols) return grid
  const rows = bottom - top
  const cols = right - left
  const cells: string[] = []
  const empty: boolean[] = []
  const outside: boolean[] = []
  const marks: string[] = []
  for (let r = top; r < bottom; r++) {
    for (let c = left; c < right; c++) {
      const i = r * grid.cols + c
      cells.push(grid.cells[i])
      empty.push(grid.empty[i])
      outside.push(grid.outside[i])
      marks.push(grid.marks[i])
    }
  }
  return {
    cols,
    rows,
    cells,
    empty,
    outside,
    marks,
    rowLabels: grid.rowLabels.slice(top, bottom),
    colLabels: grid.colLabels.slice(left, right),
  }
}

function compactPalette(clustered: { colors: Rgb[]; indexOf: number[] }, samples: Rgb[]): { colors: Rgb[]; indexOf: number[] } {
  const colors = clustered.colors.map((c) => ({ ...c }))
  const indexOf = clustered.indexOf.slice()
  const counts = () => {
    const n = colors.map(() => 0)
    for (const idx of indexOf) n[idx] = (n[idx] ?? 0) + 1
    return n
  }
  let guard = 0
  while (colors.length > 1 && guard++ < 20) {
    const n = counts()
    let bestI = -1
    let bestJ = -1
    let bestD = Infinity
    for (let i = 0; i < colors.length; i++) {
      for (let j = i + 1; j < colors.length; j++) {
        const d = dist(colors[i], colors[j])
        const rare = Math.min(n[i], n[j]) <= Math.max(2, Math.round(samples.length * 0.04))
        const bothGrey = chromaOf(colors[i]) < 26 && chromaOf(colors[j]) < 26
        const closeHue =
          Math.abs(luminance(colors[i]) - luminance(colors[j])) < 24 &&
          Math.abs(chromaOf(colors[i]) - chromaOf(colors[j])) < 20
        const limit = colors.length > 6 ? 50 : bothGrey ? 44 : closeHue ? 42 : rare ? 32 : 26
        if (d < bestD && d <= limit) {
          bestD = d
          bestI = i
          bestJ = j
        }
      }
    }
    if (bestI < 0) break
    const from = Math.max(bestI, bestJ)
    const to = Math.min(bestI, bestJ)
    for (let i = 0; i < indexOf.length; i++) {
      if (indexOf[i] === from) indexOf[i] = to
      else if (indexOf[i] > from) indexOf[i] -= 1
    }
    colors.splice(from, 1)
    const sums = colors.map(() => ({ r: 0, g: 0, b: 0, n: 0 }))
    for (let i = 0; i < samples.length; i++) {
      const idx = indexOf[i] ?? 0
      const sample = samples[i]
      if (!sample || !sums[idx]) continue
      sums[idx].r += sample.r
      sums[idx].g += sample.g
      sums[idx].b += sample.b
      sums[idx].n += 1
    }
    for (let i = 0; i < colors.length; i++) {
      if (!sums[i].n) continue
      colors[i] = { r: sums[i].r / sums[i].n, g: sums[i].g / sums[i].n, b: sums[i].b / sums[i].n }
    }
  }
  return {
    colors: colors.map((c) => ({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) })),
    indexOf,
  }
}

function trimSharedRows(grids: DetectedGrid[]): DetectedGrid[] {
  const out = grids.map((g) => ({ ...g, cells: [...g.cells], empty: [...g.empty], outside: [...g.outside], marks: [...g.marks], rowLabels: [...g.rowLabels], colLabels: [...g.colLabels] }))
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i]
    const b = out[i + 1]
    if (a.rows < 4) continue
    const last = a.rowLabels[a.rowLabels.length - 1]
    const first = b.rowLabels[0]
    if (!last || last !== first) continue
    a.rows -= 1
    a.cells = a.cells.slice(0, a.cols * a.rows)
    a.empty = a.empty.slice(0, a.cols * a.rows)
    a.outside = a.outside.slice(0, a.cols * a.rows)
    a.marks = a.marks.slice(0, a.cols * a.rows)
    a.rowLabels = a.rowLabels.slice(0, a.rows)
  }
  return out
}

function fallbackRows(rows: number): string[] {
  return Array.from({ length: rows }, (_, i) => String(rows - i))
}

function fallbackCols(cols: number): string[] {
  return Array.from({ length: cols }, (_, i) => String(cols - i))
}
