// Runs page.html's browser MediaPipe over every clip in headless Chrome and saves one .npy per clip (frames x 258, raw,
// in the model's order), so compare.py reads it like the Python extractors' output.
// node run.mjs --frames ~/Datasets/INCLUDE/frames --model ~/Datasets/mediapipe/holistic_landmarker.task \
//   --out ~/Datasets/INCLUDE/features --delegate CPU|GPU [--legacy] [--shard 0/3] [--only 48-MVI_9992 ...]
// --legacy uses page-legacy.html (Google's older JavaScript Holistic) instead of the tasks HolisticLandmarker.
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = {}
for (let i = 2; i < process.argv.length; i++) {
  const key = process.argv[i].replace(/^--/, '')
  const values = []
  while (process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) values.push(process.argv[++i])
  args[key] = key === 'only' ? values : (values[0] ?? true)
}
const framesDir = resolve(args.frames)
const outDir = join(resolve(args.out), args.legacy ? 'browser-legacy' : `browser-${args.delegate.toLowerCase()}`)
mkdirSync(outDir, { recursive: true })
let clips = JSON.parse(readFileSync(join(framesDir, 'manifest.json'), 'utf8')).clips
if (args.only?.length) clips = clips.filter((c) => args.only.includes(c.clip))
// --shard i/n: this run takes every n-th clip starting at i, so several Chromes can share the work
if (args.shard) { const [i, n] = args.shard.split('/').map(Number); clips = clips.filter((_, k) => k % n === i) }

// A small file server: the page, its package, the frames and the model.
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.jpg': 'image/jpeg' }
const roots = [['/frames/', framesDir], ['/model/', dirname(resolve(args.model))], ['/node_modules/', join(here, 'node_modules')], ['/', here]]
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const [prefix, root] = roots.find(([p]) => path.startsWith(p))
  const file = resolve(root, path.slice(prefix.length) || 'page.html')
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`

// .npy version 1.0: magic, header length, a Python dict padded to a multiple of 64 bytes, then the raw float32 data.
function npy(data, rows) {
  let header = `{'descr': '<f4', 'fortran_order': False, 'shape': (${rows}, 258), }`
  header += ' '.repeat(64 - ((10 + header.length + 1) % 64)) + '\n'
  const head = Buffer.alloc(10)
  head.write('\x93NUMPY', 0, 'latin1')
  head[6] = 1
  head[7] = 0
  head.writeUInt16LE(header.length, 8)
  return Buffer.concat([head, Buffer.from(header, 'latin1'), data])
}

const port = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn('google-chrome-stable', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/parity-cdp-${port}`, '--no-first-run',
  // GPU_FLAGS picks how WebGL runs; the default is SwiftShader, a software GPU that always works but is slow.
  ...(process.env.GPU_FLAGS ? process.env.GPU_FLAGS.split(' ') : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank',
], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 80 && !target; i++) {
  await sleep(250)
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const pending = new Map()
const errors = []
ws.addEventListener('message', (m) => {
  const msg = JSON.parse(m.data)
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description)
})
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
await send('Runtime.enable')
await send('Page.navigate', { url: `${base}/${args.legacy ? 'page-legacy.html' : 'page.html'}` })
for (let i = 0; i < 40 && !(await send('Runtime.evaluate', { expression: 'window.ready === true', returnByValue: true })).result?.result?.value; i++) await sleep(250)

const renderer = await send('Runtime.evaluate', { expression: `(() => { const gl = document.createElement('canvas').getContext('webgl2'); const x = gl && gl.getExtension('WEBGL_debug_renderer_info'); return gl ? (x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'webgl2') : 'no webgl2' })()`, returnByValue: true })
console.log('WebGL renderer:', renderer.result?.result?.value)
for (const c of clips) {
  if (existsSync(join(outDir, `${c.clip}.npy`))) continue // already done
  const res = await send('Runtime.evaluate', {
    expression: `window.extract(${JSON.stringify({ clip: c.clip, frames: c.frames, fps: c.fps, delegate: args.delegate })})`,
    awaitPromise: true, returnByValue: true,
  })
  const value = res.result?.result?.value
  if (!value) { console.log(`${c.clip}: failed`, JSON.stringify(res.result?.exceptionDetails?.exception?.description ?? res.result).slice(0, 300)); continue }
  writeFileSync(join(outDir, `${c.clip}.npy`), npy(Buffer.from(value.data, 'base64'), c.frames))
  console.log(`${c.clip}: ${c.frames} frames | ${args.legacy ? 'browser legacy' : `browser ${args.delegate}`} ${value.msPerFrame.toFixed(0)} ms/frame`)
}
if (errors.length) console.log('page errors:\n  ' + errors.join('\n  '))
ws.close(); chrome.kill('SIGKILL'); server.close()
process.exit(0)
