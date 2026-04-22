import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { filePathToMediaUrl } from '../media/mediaProtocol'
import {
  createBlankProject,
  listRecentProjects,
  openProject,
  saveProject
} from './projectStore'

describe('projectStore', () => {
  it('creates, saves, opens, and lists blank projects', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'snapcast-store-'))

    const created = await createBlankProject(tmpDir, { name: ' Demo Project ' })
    expect(created.project.name).toBe('Demo Project')
    expect(created.project.media).toBeNull()
    expect(created.projectPath).toMatch(/project\.json$/)
    expect(created.assets).toEqual({})

    const recentsAfterCreate = await listRecentProjects(tmpDir)
    expect(recentsAfterCreate).toHaveLength(1)
    expect(recentsAfterCreate[0].missing).toBe(false)
    expect(recentsAfterCreate[0].projectPath).toBe(created.projectPath)

    const saved = await saveProject(tmpDir, created.projectPath, {
      ...created.project,
      name: 'Renamed Project'
    })
    expect(saved.project.name).toBe('Renamed Project')
    expect(saved.project.updatedAt).not.toBe(created.project.updatedAt)

    const opened = await openProject(tmpDir, created.projectPath)
    expect(opened.project.name).toBe('Renamed Project')
    expect(opened.assets).toEqual({})

    const recentsAfterOpen = await listRecentProjects(tmpDir)
    expect(recentsAfterOpen).toHaveLength(1)
    expect(recentsAfterOpen[0].name).toBe('Renamed Project')
  })

  it('marks recent projects as missing without dropping the record', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'snapcast-store-'))
    const created = await createBlankProject(tmpDir, { name: 'Missing Soon' })

    await fs.rm(created.folderPath, { recursive: true, force: true })

    const recents = await listRecentProjects(tmpDir)
    expect(recents).toHaveLength(1)
    expect(recents[0].missing).toBe(true)
  })

  it('returns project-local media file urls for saved projects', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'snapcast-store-'))
    const created = await createBlankProject(tmpDir, { name: 'Media Project' })
    const mediaDir = path.join(created.folderPath, 'media')
    const screenPath = path.join(mediaDir, 'screen.webm')
    const micPath = path.join(mediaDir, 'mic.webm')
    const escapedPath = path.join(tmpDir, 'escaped.webm')

    await fs.writeFile(screenPath, 'screen')
    await fs.writeFile(micPath, 'mic')
    await fs.writeFile(escapedPath, 'outside')

    const saved = await saveProject(tmpDir, created.projectPath, {
      ...created.project,
      media: {
        screenVideoPath: 'media/screen.webm',
        micAudioPath: 'media/mic.webm',
        systemAudioPath: '../escaped.webm',
        duration: 12.5,
        capture: {},
        inputEventsPath: 'metadata/input-events.json',
        inputEventSummary: {
          cursorSamples: 0,
          clicks: 0,
          scrolls: 0,
          keys: 0,
          hookAvailable: false,
          fallbackUsed: true
        }
      },
      timeline: {
        trimStart: 0,
        trimEnd: 12.5,
        cuts: []
      }
    })

    expect(saved.assets.screenVideoUrl).toBe(filePathToMediaUrl(screenPath))
    expect(saved.assets.micAudioUrl).toBe(filePathToMediaUrl(micPath))
    expect(saved.assets.systemAudioUrl).toBeUndefined()
  })
})
