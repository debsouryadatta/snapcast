import { describe, expect, it } from 'vitest'
import { mapGlobalPointToSource } from './coordinateMapping'
import type { CaptureMetadata } from './types'

const baseCapture: CaptureMetadata = {
  sourceType: 'display',
  sourceId: 'screen:1:0',
  sourceName: 'Entire screen',
  bounds: { x: 0, y: 0, width: 1440, height: 900 },
  scaleFactor: 1,
  fps: 60,
  startedAtMonotonicMs: 1000
}

describe('mapGlobalPointToSource', () => {
  it('maps top-left display clicks near normalized zero', () => {
    const point = mapGlobalPointToSource({ x: 0, y: 0 }, baseCapture)

    expect(point).toEqual({
      x: 0,
      y: 0,
      normalizedX: 0,
      normalizedY: 0
    })
  })

  it('maps bottom-right display clicks near normalized one', () => {
    const point = mapGlobalPointToSource({ x: 1440, y: 900 }, baseCapture)

    expect(point).toEqual({
      x: 1440,
      y: 900,
      normalizedX: 1,
      normalizedY: 1
    })
  })

  it('maps window capture with a non-zero desktop origin', () => {
    const point = mapGlobalPointToSource(
      { x: 300, y: 250 },
      {
        ...baseCapture,
        sourceType: 'window',
        bounds: { x: 100, y: 50, width: 800, height: 600 }
      }
    )

    expect(point).toEqual({
      x: 200,
      y: 200,
      normalizedX: 0.25,
      normalizedY: 1 / 3
    })
  })

  it('maps selected area capture with positive monitor origin', () => {
    const point = mapGlobalPointToSource(
      { x: 2100, y: 400 },
      {
        ...baseCapture,
        sourceType: 'area',
        bounds: { x: 1920, y: 100, width: 960, height: 540 }
      }
    )

    expect(point).toEqual({
      x: 180,
      y: 300,
      normalizedX: 0.1875,
      normalizedY: 5 / 9
    })
  })

  it('maps Retina source pixels using scale factor', () => {
    const point = mapGlobalPointToSource(
      { x: 720, y: 450 },
      {
        ...baseCapture,
        scaleFactor: 2
      }
    )

    expect(point).toEqual({
      x: 1440,
      y: 900,
      normalizedX: 0.5,
      normalizedY: 0.5
    })
  })

  it('maps secondary displays with negative origins', () => {
    const point = mapGlobalPointToSource(
      { x: -960, y: 540 },
      {
        ...baseCapture,
        bounds: { x: -1920, y: 0, width: 1920, height: 1080 }
      }
    )

    expect(point).toEqual({
      x: 960,
      y: 540,
      normalizedX: 0.5,
      normalizedY: 0.5
    })
  })

  it('remaps normalized coordinates after crop', () => {
    const point = mapGlobalPointToSource(
      { x: 500, y: 300 },
      {
        ...baseCapture,
        bounds: { x: 0, y: 0, width: 1000, height: 600 },
        crop: { x: 250, y: 150, width: 500, height: 300 }
      }
    )

    expect(point).toEqual({
      x: 250,
      y: 150,
      normalizedX: 0.5,
      normalizedY: 0.5
    })
  })

  it('returns null for points outside capture bounds', () => {
    expect(mapGlobalPointToSource({ x: -1, y: 100 }, baseCapture)).toBeNull()
    expect(mapGlobalPointToSource({ x: 100, y: 901 }, baseCapture)).toBeNull()
  })

  it('returns null for points outside crop bounds', () => {
    const point = mapGlobalPointToSource(
      { x: 100, y: 100 },
      {
        ...baseCapture,
        crop: { x: 300, y: 200, width: 600, height: 400 }
      }
    )

    expect(point).toBeNull()
  })

  it('returns null for invalid capture geometry', () => {
    expect(
      mapGlobalPointToSource(
        { x: 0, y: 0 },
        {
          ...baseCapture,
          bounds: { x: 0, y: 0, width: 0, height: 900 }
        }
      )
    ).toBeNull()
  })
})
