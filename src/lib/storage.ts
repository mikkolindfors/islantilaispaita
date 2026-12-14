import { normalizeGridColLabels, normalizeGridMarks } from './gridEdit'
import { SWEATER_PLACEMENTS, type Grid, type StoreData, type Sweater, type SweaterPlacement } from '../types'

const KEY = 'islantilaispaita.v1'

const empty = (): StoreData => ({ version: 1, sweaters: [] })

export function loadStore(): StoreData {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as StoreData
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.sweaters)) return empty()
    return {
      version: 1,
      sweaters: parsed.sweaters.map((sweater) => {
        const mainColor = normalizeMainColor(sweater.mainColor)
        const grids = Array.isArray(sweater.grids)
          ? sweater.grids.map((grid) => normalizeGridColLabels(normalizeGridMarks(grid)))
          : []
        return {
          ...sweater,
          placements: normalizePlacements(sweater.placements),
          placementGrids: normalizePlacementGrids(sweater.placementGrids, grids, sweater.placements),
          stitchesAround: normalizeStitchesAround(sweater.stitchesAround),
          ...(mainColor ? { mainColor } : { mainColor: undefined }),
          grids,
        }
      }),
    }
  } catch {
    return empty()
  }
}

export function saveStore(data: StoreData): void {
  localStorage.setItem(KEY, JSON.stringify(data))
}

export function uid(): string {
  if (crypto.randomUUID) return crypto.randomUUID()
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function touch(sweater: Sweater): Sweater {
  return { ...sweater, updatedAt: Date.now() }
}

const PLACEMENT_SET = new Set<string>(SWEATER_PLACEMENTS)

/** Accept a stored hex yarn color. Invalid or missing values stay unset. */
export function normalizeMainColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const raw = value.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw
  if (/^[0-9a-f]{6}$/.test(raw)) return `#${raw}`
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`
  }
  return undefined
}

export const DEFAULT_STITCHES_AROUND = 240

/** Keep known wrap locations. Older saves without the field start with the yoke. */
export function normalizePlacements(value: unknown): SweaterPlacement[] {
  if (!Array.isArray(value)) return ['kaulus']
  const next: SweaterPlacement[] = []
  for (const item of value) {
    if (typeof item !== 'string' || !PLACEMENT_SET.has(item)) continue
    const placement = item as SweaterPlacement
    if (!next.includes(placement)) next.push(placement)
  }
  return next
}

/** Body circumference in stitches. Invalid or missing values use 240. */
export function normalizeStitchesAround(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(n)) return DEFAULT_STITCHES_AROUND
  return Math.max(20, Math.min(800, Math.round(n)))
}

/**
 * One grid per body position. Older saves that only stored global placements
 * assign the first grid to each of those positions.
 */
export function normalizePlacementGrids(
  value: unknown,
  grids: Grid[],
  legacyPlacements?: unknown,
): Partial<Record<SweaterPlacement, string>> {
  const ids = new Set(grids.map((grid) => grid.id))
  const next: Partial<Record<SweaterPlacement, string>> = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const placement of SWEATER_PLACEMENTS) {
      const gridId = (value as Record<string, unknown>)[placement]
      if (typeof gridId === 'string' && ids.has(gridId)) next[placement] = gridId
    }
    return next
  }
  const fallback = grids[0]?.id
  if (!fallback) return next
  for (const placement of normalizePlacements(legacyPlacements)) next[placement] = fallback
  return next
}

export function assignedPlacements(
  placementGrids: Partial<Record<SweaterPlacement, string>> | undefined,
): SweaterPlacement[] {
  return SWEATER_PLACEMENTS.filter((placement) => Boolean(placementGrids?.[placement]))
}
