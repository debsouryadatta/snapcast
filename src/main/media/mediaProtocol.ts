export const SNAPCAST_MEDIA_PROTOCOL = 'snapcast-media'
const SNAPCAST_MEDIA_HOST = 'project'

export function filePathToMediaUrl(filePath: string): string {
  return `${SNAPCAST_MEDIA_PROTOCOL}://${SNAPCAST_MEDIA_HOST}/${encodeURIComponent(filePath)}`
}

export function mediaUrlToFilePath(url: string): string {
  const parsed = new URL(url)
  if (parsed.protocol !== `${SNAPCAST_MEDIA_PROTOCOL}:`) {
    throw new Error('Unsupported media protocol.')
  }
  if (parsed.hostname !== SNAPCAST_MEDIA_HOST) {
    throw new Error('Unsupported media host.')
  }

  const encodedPath = parsed.pathname.slice(1)
  if (!encodedPath) {
    throw new Error('Missing media path.')
  }

  return decodeURIComponent(encodedPath)
}
