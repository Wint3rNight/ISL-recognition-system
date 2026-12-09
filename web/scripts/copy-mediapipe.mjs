// Copies the files the Translate page's MediaPipe needs from node_modules into public/mediapipe/holistic/, so the site
// serves them itself (no third-party CDN, and they work behind the service worker). Runs before `npm run dev` and
// `npm run build`. Only the "full" pose model is copied: the site runs model complexity 1, like the training data.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(web, 'node_modules', '@mediapipe', 'holistic')
const to = join(web, 'public', 'mediapipe', 'holistic')
const files = [
  'holistic.js',
  'holistic.binarypb',
  'holistic_solution_packed_assets.data',
  'holistic_solution_packed_assets_loader.js',
  'holistic_solution_simd_wasm_bin.js',
  'holistic_solution_simd_wasm_bin.wasm',
  'holistic_solution_simd_wasm_bin.data',
  'holistic_solution_wasm_bin.js', // for the rare browser without WebAssembly SIMD
  'holistic_solution_wasm_bin.wasm',
  'pose_landmark_full.tflite',
]
mkdirSync(to, { recursive: true })
for (const file of files) copyFileSync(join(from, file), join(to, file))
console.log(`copied ${files.length} MediaPipe files to public/mediapipe/holistic/`)
