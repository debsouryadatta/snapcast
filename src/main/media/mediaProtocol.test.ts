import { describe, expect, it } from 'vitest'
import { filePathToMediaUrl, mediaUrlToFilePath } from './mediaProtocol'

describe('mediaProtocol', () => {
  it('round-trips absolute file paths through Snapcast media urls', () => {
    const filePath = '/Users/demo/Library/Application Support/snapcast/projects/demo/media/screen.webm'
    const mediaUrl = filePathToMediaUrl(filePath)

    expect(mediaUrl).toBe(
      'snapcast-media://project/%2FUsers%2Fdemo%2FLibrary%2FApplication%20Support%2Fsnapcast%2Fprojects%2Fdemo%2Fmedia%2Fscreen.webm'
    )
    expect(mediaUrlToFilePath(mediaUrl)).toBe(filePath)
  })

  it('rejects unsupported media urls', () => {
    expect(() => mediaUrlToFilePath('file:///tmp/screen.webm')).toThrow('Unsupported media protocol.')
    expect(() => mediaUrlToFilePath('snapcast-media://other/%2Ftmp%2Fscreen.webm')).toThrow(
      'Unsupported media host.'
    )
  })
})
