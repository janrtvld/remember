import { execFile } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { build } from 'vite'
import { reviewArchive } from './store'

process.umask(0o077)
const demo = process.argv.includes('--demo')
const port = demo ? 4319 : 4317
const host = '127.0.0.1'
const origin = `http://${host}:${port}`
const directory = demo
  ? mkdtempSync(join(tmpdir(), 'remember-review-'))
  : join(homedir(), 'Library/Application Support/Remember/daily-review')
if (demo) {
  const db = new DatabaseSync(join(directory, 'evidence.sqlite'))
  db.exec(`CREATE TABLE workday(id,local_day,started_at,memory_json);
    CREATE TABLE work_item(id,title,created_at,user_edited_title);
    CREATE TABLE work_item_source(work_item_id,workday_id,kind);
    INSERT INTO work_item VALUES(1,'Check the deployment logs',1,0),(2,'Send Nina the revised contract',2,0);
    INSERT INTO work_item_source VALUES(1,1,'observed'),(2,1,'meeting');`)
  const insert = db.prepare('INSERT INTO workday VALUES(?,?,?,?)')
  insert.run(
    1,
    '2026-10-29',
    2,
    JSON.stringify({
      summary:
        'You reviewed the Atlas rollout with Nina and agreed on renewal pricing. The afternoon focused on preparing the revised contract and following the team’s deployment.',
      outcomes: ['Agreed on renewal pricing with Nina', 'Released Atlas 2.3 to all customers'],
    })
  )
  insert.run(2, '2026-10-28', 1, JSON.stringify({ summary: 'You compared two approaches for the Atlas search index.' }))
  db.close()
}
const archive = reviewArchive(directory)
// Serve only the built assets, never the source tree or Vite development endpoints.
const output = await build({
  root: resolve(import.meta.dirname, '../../../web'),
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  build: { write: false, rollupOptions: { input: resolve(import.meta.dirname, '../../../web/review/index.html') } },
})
if (!Array.isArray(output) && !('output' in output)) throw new Error('Review assets were not built')
const assets = new Map(
  (Array.isArray(output) ? output : [output]).flatMap((result) =>
    result.output.map((asset) => [asset.fileName, asset] as const)
  )
)
createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'"
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  const fail = (status: number) => res.writeHead(status).end()
  if (req.headers.host !== `${host}:${port}`) return fail(403)
  if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) return fail(400)
  const url = new URL(req.url, origin)
  const asset = assets.get(url.pathname === '/' ? 'review/index.html' : url.pathname.slice(1))
  if (asset && req.method === 'GET') {
    res.setHeader(
      'Content-Type',
      asset.fileName.endsWith('.html')
        ? 'text/html; charset=utf-8'
        : asset.type === 'chunk'
          ? 'text/javascript'
          : 'text/css'
    )
    return res.end(asset.type === 'chunk' ? asset.code : asset.source)
  }
  if (req.headers['x-review'] !== '1' || req.headers['sec-fetch-site'] !== 'same-origin') return fail(403)
  res.setHeader('Content-Type', 'application/json')
  try {
    const day = url.searchParams.get('day')
    if (url.pathname !== '/api') return fail(404)
    if (req.method === 'GET') return res.end(JSON.stringify(day ? archive.load(day) : archive.list()))
    if (
      req.method !== 'POST' ||
      !day ||
      req.headers.origin !== origin ||
      req.headers['content-type'] !== 'application/json'
    )
      return fail(403)
    let body = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      body += part
      if (body.length > 512000) return fail(413)
    }
    const { revision, entries } = JSON.parse(body)
    res.end(JSON.stringify(archive.save(day, revision, entries)))
  } catch (error) {
    fail(error instanceof Error && error.message === 'stale' ? 409 : 400)
  }
}).listen(port, host, () => {
  console.log(`Remember Review${demo ? ' (sample)' : ''}  ${origin}`)
  if (process.argv.includes('--open')) execFile('open', [origin])
})
