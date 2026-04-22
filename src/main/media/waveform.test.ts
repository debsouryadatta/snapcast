import { describe, expect, it } from 'vitest'
import { calculateWaveformPeaks } from './waveform'

describe('waveform', () => {
  it('calculates normalized peaks from 16-bit PCM buckets', () => {
    const samples = [0, 8192, -16384, 32767, 0, -32768, 4096, -4096]
    const pcm = Buffer.alloc(samples.length * 2)
    samples.forEach((sample, index) => {
      pcm.writeInt16LE(sample, index * 2)
    })

    expect(calculateWaveformPeaks(pcm, 4)).toEqual([0.25, 1, 1, 0.125])
  })

  it('returns silent peaks when no PCM samples are available', () => {
    expect(calculateWaveformPeaks(Buffer.alloc(0), 3)).toEqual([0, 0, 0])
  })
})
