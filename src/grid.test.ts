import { describe, expect, it } from 'vitest'
import { layout, rowCounts } from './grid'

const screen = { left: 0, top: 25, width: 1920, height: 1055 }

describe('rowCounts', () => {
  it('matches the agreed pattern', () => {
    expect(rowCounts(1)).toEqual([1])
    expect(rowCounts(2)).toEqual([2])
    expect(rowCounts(3)).toEqual([3])
    expect(rowCounts(4)).toEqual([2, 2])
    expect(rowCounts(5)).toEqual([3, 2])
    expect(rowCounts(8)).toEqual([4, 4])
    expect(rowCounts(9)).toEqual([3, 3, 3])
    expect(rowCounts(12)).toEqual([4, 4, 4])
  })
})

describe('layout', () => {
  it('splits 2 windows 50/50', () => {
    expect(layout(2, screen)).toEqual([
      { left: 0, top: 25, width: 960, height: 1055 },
      { left: 960, top: 25, width: 960, height: 1055 }
    ])
  })

  it('always covers the full area with no gaps', () => {
    for (let n = 1; n <= 16; n++) {
      const rects = layout(n, screen)
      expect(rects).toHaveLength(n)
      const covered = rects.reduce((sum, r) => sum + r.width * r.height, 0)
      expect(covered).toBe(screen.width * screen.height)
    }
  })
})
