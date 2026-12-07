import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  agentLoginShellEnvironment,
  agentProcessEnvironment,
  agentStatus,
  parseNullDelimitedEnvironment,
} from '../agentPaths'

test('reads and shares a pending login-shell environment without blocking the event loop', async (context) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'remember-shell-environment-'))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  const shell = path.join(directory, 'shell')
  writeFileSync(shell, '#!/bin/sh\n/bin/sleep 0.05\nprintf "PATH=/usr/bin:/bin\\0PROJECT=work\\0"\n', { mode: 0o755 })
  const environment = { SHELL: shell }
  let timerFired = false
  const timer = setTimeout(() => {
    timerFired = true
  }, 0)
  context.after(() => clearTimeout(timer))
  const pending = agentLoginShellEnvironment(directory, environment)
  assert.equal(agentLoginShellEnvironment(directory, environment), pending)
  assert.deepEqual(await pending, { PATH: '/usr/bin:/bin', PROJECT: 'work' })
  assert.equal(timerFired, true)
  assert.equal(agentLoginShellEnvironment(directory, environment), pending)
})

test('falls back to an empty shell environment after a failed launch', async (context) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'remember-shell-unavailable-'))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  assert.deepEqual(await agentLoginShellEnvironment(directory, { SHELL: path.join(directory, 'missing-shell') }), {})
})

test('puts the agent directory first and keeps login-shell and desktop paths', () => {
  const environment = agentProcessEnvironment(
    '/Users/tom/.bun/bin/codex',
    '/Users/tom',
    { PATH: '/usr/bin:/bin' },
    { PATH: '/Applications/Bun/bin:/usr/bin', PROJECT: 'work' }
  )

  assert.equal(environment.PATH?.split(':')[0], '/Users/tom/.bun/bin')
  assert.match(environment.PATH ?? '', /\/Applications\/Bun\/bin.*\/usr\/bin.*\/bin/)
  assert.equal(environment.HOME, '/Users/tom')
  assert.equal(environment.PROJECT, 'work')
})

test('parses null-delimited login shell environments without truncating values', () => {
  assert.deepEqual(parseNullDelimitedEnvironment('PATH=/usr/bin:/bin\0CODEX_HOME=/Users/tom/Codex Home\0'), {
    PATH: '/usr/bin:/bin',
    CODEX_HOME: '/Users/tom/Codex Home',
  })
})

test('reads Codex sign-in from its status exit code', () => {
  assert.equal(agentStatus('codex', { kind: 'exited', code: 0, output: 'Logged in using ChatGPT' }), 'ready')
  assert.equal(agentStatus('codex', { kind: 'exited', code: 1, output: 'Not logged in' }), 'signed-out')
  assert.equal(agentStatus('codex', { kind: 'failed' }), 'error')
})

test('reads Claude sign-in from its JSON status', () => {
  assert.equal(
    agentStatus('claude', { kind: 'exited', code: 0, output: 'Update available\n{"loggedIn":true}' }),
    'ready'
  )
  assert.equal(agentStatus('claude', { kind: 'exited', code: 0, output: '{"loggedIn":false}' }), 'signed-out')
  assert.equal(agentStatus('claude', { kind: 'exited', code: 1, output: 'not-json' }), 'error')
})
