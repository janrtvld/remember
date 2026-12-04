import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  MEETING_END_AFTER_MS,
  MEETING_REARM_AFTER_MS,
  MEETING_START_HOLD_MS,
  MeetingDetector,
  meetingAppName,
} from '../meetingDetection'

const zoom = { bundleId: 'us.zoom.xos', name: 'zoom.us', pid: 10 }
const chrome = { bundleId: 'com.google.Chrome', name: 'Google Chrome', pid: 11 }
const idle = { manualMeetingRecording: false, automaticAudioCapture: false }
const recording = { manualMeetingRecording: true, automaticAudioCapture: false }

describe('meetingAppName', () => {
  it('names call apps and browsers, and ignores dictation and system microphone users', () => {
    assert.equal(meetingAppName(zoom), 'Zoom')
    assert.equal(meetingAppName(chrome), 'Google Chrome')
    assert.equal(meetingAppName({ bundleId: 'com.apple.avconferenced', name: 'avconferenced', pid: 1 }), 'FaceTime')
    assert.equal(meetingAppName({ bundleId: 'com.electron.wispr-flow', name: 'Wispr Flow', pid: 1 }), null)
    assert.equal(meetingAppName({ bundleId: 'com.apple.SiriNCService', name: 'Siri', pid: 1 }), null)
    assert.equal(meetingAppName({ bundleId: 'pid.42', name: 'pid.42', pid: 42 }), null)
  })
})

describe('MeetingDetector', () => {
  it('prompts once after an app holds the microphone, not for short blips', () => {
    const detector = new MeetingDetector()
    detector.observe([chrome], 0)
    detector.observe([], 1_000)
    assert.equal(detector.evaluate(MEETING_START_HOLD_MS + 1_000, idle), null)

    detector.observe([zoom], 10_000)
    assert.equal(detector.evaluate(10_000 + MEETING_START_HOLD_MS - 1, idle), null)
    assert.deepEqual(detector.evaluate(10_000 + MEETING_START_HOLD_MS, idle), {
      kind: 'detected',
      bundleId: zoom.bundleId,
      appName: 'Zoom',
    })
    assert.equal(detector.evaluate(60_000, idle), null)
  })

  it('treats a quick rejoin as the same call and a later return as a new one', () => {
    const detector = new MeetingDetector()
    detector.observe([zoom], 0)
    assert.equal(detector.evaluate(MEETING_START_HOLD_MS, idle)?.kind, 'detected')
    detector.observe([], 10_000)
    detector.observe([zoom], 20_000)
    assert.equal(detector.evaluate(20_000 + MEETING_START_HOLD_MS, idle), null)

    detector.observe([], 30_000)
    const later = 30_000 + MEETING_REARM_AFTER_MS + 1
    detector.observe([zoom], later)
    assert.equal(detector.evaluate(later + MEETING_START_HOLD_MS, idle)?.kind, 'detected')
  })

  it('stays quiet while always-on capture or a manual recording covers the call', () => {
    const detector = new MeetingDetector()
    detector.observe([zoom], 0)
    assert.equal(detector.evaluate(MEETING_START_HOLD_MS, { ...idle, automaticAudioCapture: true }), null)
    assert.equal(detector.evaluate(MEETING_START_HOLD_MS * 2, idle), null)

    detector.observe([chrome], 100_000)
    assert.equal(detector.evaluate(100_000 + MEETING_START_HOLD_MS, recording), null)
  })

  it('reports the end of a recorded call once its app releases the microphone', () => {
    const detector = new MeetingDetector()
    detector.observe([zoom], 0)
    assert.equal(detector.evaluate(MEETING_START_HOLD_MS, idle)?.kind, 'detected')
    assert.equal(detector.evaluate(10_000, recording), null)

    detector.observe([], 60_000)
    assert.equal(detector.evaluate(60_000 + MEETING_END_AFTER_MS - 1, recording), null)
    assert.deepEqual(detector.evaluate(60_000 + MEETING_END_AFTER_MS, recording), {
      kind: 'ended',
      bundleId: zoom.bundleId,
      appName: 'Zoom',
    })
    assert.equal(detector.evaluate(200_000, recording), null)
    assert.equal(detector.evaluate(200_001, idle), null)
  })
})
