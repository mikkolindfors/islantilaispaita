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
  /** Printed row numbers, top to bottom. After a row/column edit these are consecutive from 1 at the bottom. */
  rowLabels?: string[]
  /** Column numbers, left to right. Always right-to-left: rightmost is 1. */
  colLabels?: string[]
  /** When true, the on-screen grid is collapsed so the palette is easier to reach. */
  collapsed?: boolean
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
