export type Rgb = { r: number; g: number; b: number }

export function rgbToHex({ r, g, b }: Rgb): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

export function hexToRgb(hex: string): Rgb {
  const raw = hex.replace('#', '')
  const n = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  return {
    r: parseInt(n.slice(0, 2), 16) || 0,
    g: parseInt(n.slice(2, 4), 16) || 0,
    b: parseInt(n.slice(4, 6), 16) || 0,
  }
}

export function dist(a: Rgb, b: Rgb): number {
  const dr = a.r - b.r
  const dg = a.g - b.g
  const db = a.b - b.b
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

export function luminance({ r, g, b }: Rgb): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Cluster nearby sampled colors so a chart gets a small usable palette. */
export function clusterColors(samples: Rgb[], threshold = 32): { colors: Rgb[]; indexOf: number[] } {
  const clusters: { sum: Rgb; count: number; center: Rgb }[] = []
  const indexOf: number[] = []

  for (const sample of samples) {
    let best = -1
    let bestD = threshold
    for (let i = 0; i < clusters.length; i++) {
      const d = dist(sample, clusters[i].center)
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    if (best < 0) {
      clusters.push({
        sum: { ...sample },
        count: 1,
        center: { ...sample },
      })
      indexOf.push(clusters.length - 1)
    } else {
      const c = clusters[best]
      c.sum.r += sample.r
      c.sum.g += sample.g
      c.sum.b += sample.b
      c.count += 1
      c.center = {
        r: c.sum.r / c.count,
        g: c.sum.g / c.count,
        b: c.sum.b / c.count,
      }
      indexOf.push(best)
    }
  }

  // Merge clusters that drifted close after updates.
  let merged = true
  const map = clusters.map((_, i) => i)
  while (merged) {
    merged = false
    for (let i = 0; i < clusters.length; i++) {
      if (map[i] !== i) continue
      for (let j = i + 1; j < clusters.length; j++) {
        if (map[j] !== j) continue
        if (dist(clusters[i].center, clusters[j].center) < threshold * 0.85) {
          const a = clusters[i]
          const b = clusters[j]
          a.sum.r += b.sum.r
          a.sum.g += b.sum.g
          a.sum.b += b.sum.b
          a.count += b.count
          a.center = { r: a.sum.r / a.count, g: a.sum.g / a.count, b: a.sum.b / a.count }
          map[j] = i
          merged = true
        }
      }
    }
  }

  const remap = new Map<number, number>()
  const colors: Rgb[] = []
  for (let i = 0; i < clusters.length; i++) {
    if (map[i] !== i) continue
    remap.set(i, colors.length)
    colors.push({
      r: Math.round(clusters[i].center.r),
      g: Math.round(clusters[i].center.g),
      b: Math.round(clusters[i].center.b),
    })
  }

  const resolved = indexOf.map((idx) => {
    let root = idx
    while (map[root] !== root) root = map[root]
    return remap.get(root) ?? 0
  })

  return { colors, indexOf: resolved }
}

export function paletteFromCells(cells: string[]): { hex: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const cell of cells) {
    const key = cell.toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([hex, count]) => ({ hex, count }))
    .sort((a, b) => b.count - a.count || a.hex.localeCompare(b.hex))
}

export function unifyPalette(hexes: string[], threshold = 36): Map<string, string> {
  const unique = [...new Set(hexes.map((h) => h.toLowerCase()))]
  const { colors, indexOf } = clusterColors(unique.map(hexToRgb), threshold)
  const map = new Map<string, string>()
  unique.forEach((hex, i) => {
    map.set(hex, rgbToHex(colors[indexOf[i]] ?? hexToRgb(hex)))
  })
  return map
}
