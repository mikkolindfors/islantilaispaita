export type Grid = {
  id: string
  label: string
  cols: number
  rows: number
  /** Row-major hex colors, length cols * rows. */
  cells: string[]
  /** True when the stitch cell is unfilled (outline only). */
  empty?: boolean[]
  /** True when the cell is outside the drawn chart (taper / missing square). */
  outside?: boolean[]
  /** Decrease mark. Only the letter V is stored; empty string if none. */
  marks?: string[]
  /** Printed row numbers, top to bottom. */
  rowLabels?: string[]
  /** Printed column numbers, left to right. */
  colLabels?: string[]
}

export type Sweater = {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  grids: Grid[]
}

export type StoreData = {
  version: 1
  sweaters: Sweater[]
}
