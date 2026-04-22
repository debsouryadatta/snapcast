import type { SnapcastApi } from '../../preload'

declare global {
  interface Window {
    snapcast: SnapcastApi
  }
}

export {}
