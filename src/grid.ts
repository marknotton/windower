export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * How many windows go in each row.
 * 1-3 sit side by side in one row, then the grid grows a row at a time:
 * 4 = 2x2, 5-8 = 2 rows, 9-15 = 3 rows, 16+ = 4 rows...
 * Uneven counts put the extra windows in the top rows (5 = 3 over 2).
 */
export function rowCounts(n: number): number[] {
  if (n <= 0) return []
  const rows = n <= 3 ? 1 : Math.floor(Math.sqrt(n))
  const base = Math.floor(n / rows)
  const extra = n % rows
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0))
}

/** Splits `area` into `n` rects that cover it with no gaps. */
export function layout(n: number, area: Rect): Rect[] {
  const rows = rowCounts(n)
  const rects: Rect[] = []
  // Round the edges rather than the sizes so rounding never leaves a gap
  const edge = (start: number, size: number, i: number, count: number) =>
    start + Math.round((size * i) / count)

  rows.forEach((cols, r) => {
    const top = edge(area.top, area.height, r, rows.length)
    const bottom = edge(area.top, area.height, r + 1, rows.length)
    for (let c = 0; c < cols; c++) {
      const left = edge(area.left, area.width, c, cols)
      const right = edge(area.left, area.width, c + 1, cols)
      rects.push({ left, top, width: right - left, height: bottom - top })
    }
  })
  return rects
}
