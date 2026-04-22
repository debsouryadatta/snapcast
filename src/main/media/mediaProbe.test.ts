import { describe, expect, it } from 'vitest'
import { parseContainerDuration, parseLastDecodedTimestamp } from './mediaProbe'

describe('mediaProbe parsers', () => {
  it('parses a container duration from ffmpeg output', () => {
    expect(
      parseContainerDuration('Duration: 00:01:02.34, start: 0.000000, bitrate: 139 kb/s')
    ).toBe(62.34)
  })

  it('parses the final decoded timestamp when duration is unavailable', () => {
    expect(
      parseLastDecodedTimestamp(
        [
          'Duration: N/A, start: 0.000000, bitrate: N/A',
          'frame=  10 fps=0.0 time=00:00:00.20',
          'frame= 600 fps=0.0 time=00:00:10.06'
        ].join('\n')
      )
    ).toBe(10.06)
  })

  it('returns null when no duration can be found', () => {
    expect(parseContainerDuration('Duration: N/A')).toBeNull()
    expect(parseLastDecodedTimestamp('no decoded frames')).toBeNull()
  })
})
