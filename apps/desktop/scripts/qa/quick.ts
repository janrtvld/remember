import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page } from 'playwright-core'
import { DEFAULT_SETTINGS } from '../../src/main/settingsStore'
import { seedSettings } from './fixture'

export function installQuickFixture(desktop: string, profile: string) {
  seedSettings(profile, {
    audioCaptureEnabled: false,
    cloudAnalysisConsent: false,
    dictation: { ...DEFAULT_SETTINGS.dictation, enabled: false, shortcut: null, soundsEnabled: false },
    edgeWidgetEnabled: false,
    errorReportingEnabled: false,
  })

  // Keep the owned snapshot in the background and leave the dictation service stopped.
  const entry = join(desktop, 'src/main/index.ts')
  const source = readFileSync(entry, 'utf8')
  const show = 'if (show ?? !wasOpenedAtLogin) window.show()'
  const dictation = 'startDictation(() => mainWindow)'
  assert.equal(source.split(show).length, 2)
  assert.equal(source.split(dictation).length, 2)
  writeFileSync(entry, source.replace(show, "app.setActivationPolicy('accessory')").replace(dictation, ''))
}

export async function quickQa(
  launch: () => Promise<Page>,
  close: () => Promise<void>,
  checks: string[],
  option?: string
) {
  const page = await launch()
  const settings = await page.evaluate(() => window.remember.getSettings())
  assert(settings.offlineMode && settings.capturePaused && !settings.audioCaptureEnabled && !settings.dictation.enabled)
  checks.push('Hidden Remember window loaded the preload with offline settings and capture paused')

  if (option && option !== '--restart') {
    const { default: check } = await import(pathToFileURL(option).href)
    assert.equal(typeof check, 'function', 'Export a default async function accepting the Playwright page')
    await check(page)
    checks.push(`Passed ${basename(option)}`)
    return
  }

  const task = { title: 'Review the draft', description: 'Check the opening paragraph.' }
  const created = await page.evaluate((input) => window.remember.createWorkItem(input), task)
  assert(created.id)

  const verify = async (target: Page) => {
    const items = await target.evaluate(() => window.remember.listWorkItems())
    const saved = items.find((item) => item.id === created.id)
    assert.equal(saved?.title, task.title)
    assert.equal(saved?.description, task.description)
  }

  await verify(page)
  checks.push('Created and read back a task through native IPC')

  if (option === '--restart') {
    await close()
    await verify(await launch())
    checks.push('Task survived a full Electron restart')
  }
}
