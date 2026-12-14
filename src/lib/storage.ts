import { normalizeGridColLabels, normalizeGridMarks } from './gridEdit'
import { SWEATER_PLACEMENTS, type StoreData, type Sweater, type SweaterPlacement } from '../types'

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
      sweaters: parsed.sweaters.map((sweater) => ({
        ...sweater,
        placements: normalizePlacements(sweater.placements),
        grids: Array.isArray(sweater.grids)
          ? sweater.grids.map((grid) => normalizeGridColLabels(normalizeGridMarks(grid)))
          : [],
      })),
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
