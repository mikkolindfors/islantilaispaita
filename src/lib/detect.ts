import { clusterColors, rgbToHex, type Rgb } from './color'

export type DetectedGrid = {
  cols: number
  rows: number
  cells: string[]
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
    if (grid && grid.cols >= 3 && grid.rows >= 3) grids.push(grid)
  }

  if (grids.length === 0) {
    warnings.push('Kuvasta ei löytynyt ruudukkoa. Kokeile suorempaa ja tarkempaa kuvaa kaavioista.')
  }

  return { grids, warnings }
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
  const merged = mergeNearby(mergeOverlapping(comps))
  const scored: Box[] = []
  for (const c of merged) {
    if (c.w < 40 || c.h < 40 || c.w * c.h < 2000) continue
    const pad = 8
    const x = Math.max(0, c.x - pad)
    const y = Math.max(0, c.y - pad)
    const x2 = Math.min(w, c.x + c.w + pad)
    const y2 = Math.min(h, c.y + c.h + pad)
    const box = { x, y, w: x2 - x, h: y2 - y, px: 12, py: 12 }
    const px = estimatePeriod(project(ver, w, box, 'x'), 6, 36)
    const py = estimatePeriod(project(hor, w, box, 'y'), 6, 36)
    if (!px || !py) continue
    if (px.score < 0.12 || py.score < 0.12) continue
    const line = lineFraction(hor, ver, w, box)
    if (line < 0.012) continue
    scored.push({ ...box, px: px.period, py: py.period })
  }

  const split: Box[] = []
  for (const box of scored) split.push(...splitGaps(box, dens, ver, hor, w))
  const normalized = normalizePeriods(split)
  normalized.sort((a, b) => (Math.floor(a.y / 24) - Math.floor(b.y / 24)) || a.x - b.x)
  return normalized
}

function mergeNearby(boxes: Comp[]): Comp[] {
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
        const closeVertical = gapY <= 22 && xo > 0.45 * Math.min(a.w, b.w)
        const closeHorizontal = gapX <= 22 && yo > 0.45 * Math.min(a.h, b.h)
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
  // Prefer a stronger fundamental if the best lag looks like a half-period.
  if (bestP * 2 <= maxP && (scores[bestP * 2] ?? 0) > Math.max(0.16, best * 0.55)) {
    const doubled = bestP * 2
    if ((scores[doubled] ?? 0) >= (scores[bestP] ?? 0) * 0.55) {
      bestP = doubled
      best = scores[doubled] ?? best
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
  return out.length ? out : [box]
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
  void imgH
  const vx = linePositions(project(ver, imgW, box, 'x'), box.px)
  const hy = linePositions(project(hor, imgW, box, 'y'), box.py)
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
  const clustered = clusterColors(trimmed.samples, 40)
  const cells = clustered.indexOf.map((idx) => rgbToHex(clustered.colors[idx] ?? trimmed.samples[0]))
  return { cols: trimmed.cols, rows: trimmed.rows, cells }
}

function trimNarrowEdges(
  vx: number[],
  samples: Rgb[],
  cols: number,
  rows: number,
): { cols: number; rows: number; samples: Rgb[] } {
  let width = cols
  let cells = samples
  let lines = [...vx]
  const drop = (atStart: boolean) => {
    if (width < 5) return
    const widths = lines.slice(1).map((v, i) => v - lines[i])
    const sorted = [...widths].sort((a, b) => a - b)
    const med = sorted[Math.floor(sorted.length / 2)] || 1
    const edgeWidth = atStart ? widths[0] : widths[widths.length - 1]
    if (edgeWidth >= med * 0.72) return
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
  return { cols: width, rows, samples: cells }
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
  const x1 = Math.round(box.x + xA + 0.22 * (xB - xA))
  const x2 = Math.round(box.x + xB - 0.22 * (xB - xA))
  const y1 = Math.round(box.y + yA + 0.22 * (yB - yA))
  const y2 = Math.round(box.y + yB - 0.22 * (yB - yA))
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
      const p = (y * imgW + x) * 4
      rs.push(data[p])
      gs.push(data[p + 1])
      bs.push(data[p + 2])
    }
  }
  if (!rs.length) return { r: 230, g: 230, b: 230 }
  return { r: median(rs), g: median(gs), b: median(bs) }
}

function median(values: number[]): number {
  const copy = values.slice().sort((a, b) => a - b)
  return copy[Math.floor(copy.length / 2)] ?? 0
}
