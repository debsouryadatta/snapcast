import type { CaptureMetadata, SourcePoint } from './types'

interface GlobalPoint {
  x: number
  y: number
}

export function mapGlobalPointToSource(
  point: GlobalPoint,
  capture: CaptureMetadata
): SourcePoint | null {
  if (!isPositiveRect(capture.bounds) || capture.scaleFactor <= 0) {
    return null
  }

  const localDesktopX = point.x - capture.bounds.x
  const localDesktopY = point.y - capture.bounds.y

  if (
    localDesktopX < 0 ||
    localDesktopY < 0 ||
    localDesktopX > capture.bounds.width ||
    localDesktopY > capture.bounds.height
  ) {
    return null
  }

  const sourceX = localDesktopX * capture.scaleFactor
  const sourceY = localDesktopY * capture.scaleFactor
  const sourceWidth = capture.bounds.width * capture.scaleFactor
  const sourceHeight = capture.bounds.height * capture.scaleFactor

  if (capture.crop) {
    if (!isPositiveRect(capture.crop)) {
      return null
    }

    const croppedX = sourceX - capture.crop.x
    const croppedY = sourceY - capture.crop.y

    if (
      croppedX < 0 ||
      croppedY < 0 ||
      croppedX > capture.crop.width ||
      croppedY > capture.crop.height
    ) {
      return null
    }

    return {
      x: croppedX,
      y: croppedY,
      normalizedX: clamp01(croppedX / capture.crop.width),
      normalizedY: clamp01(croppedY / capture.crop.height)
    }
  }

  return {
    x: sourceX,
    y: sourceY,
    normalizedX: clamp01(sourceX / sourceWidth),
    normalizedY: clamp01(sourceY / sourceHeight)
  }
}

function isPositiveRect(rect: { width: number; height: number }): boolean {
  return Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}
