// Tunes the caption engine (web/src/core/captions.ts, the code the site runs) on recorded signing from sequences.py:
// tries every combination of its thresholds on the "seen" set, picks the one with the lowest word error rate, then
// reports it on the "unseen" set, which played no part in choosing it.
//
// node tools/captions/tune.ts ~/Datasets/INCLUDE/captions
//
// Word error rate: (wrong + missing + extra words) / signs actually signed, from the edit distance between the words
// the engine produced and the signs in the sequence. 0 is perfect.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { captionAll, DEFAULT_CAPTIONS, type CaptionOptions, type StreamResult, type Word } from '../../web/src/core/captions.ts'

interface Sequence {
  signs: string[]
  pause_ms: number
  results: StreamResult[]
}

function editDistance(a: string[], b: string[]): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

function score(sequences: Sequence[], options: Partial<CaptionOptions>) {
  let errors = 0
  let signs = 0
  let exact = 0
  let produced = 0
  let right = 0
  for (const s of sequences) {
    const words = captionAll(s.results, options).map((w) => w.sign_id ?? w.label)
    errors += editDistance(words, s.signs)
    signs += s.signs.length
    exact += Number(words.join() === s.signs.join())
    produced += words.length
    right += words.filter((w) => s.signs.includes(w)).length
  }
  return { wer: errors / signs, exact: exact / sequences.length, precision: produced ? right / produced : 0, perSign: produced / signs }
}

const dir = process.argv[2] ?? join(process.env.HOME ?? '', 'Datasets/INCLUDE/captions')
const seen: Sequence[] = JSON.parse(readFileSync(join(dir, 'seen.json'), 'utf8'))
const unseen: Sequence[] = JSON.parse(readFileSync(join(dir, 'unseen.json'), 'utf8'))

const fmt = (r: ReturnType<typeof score>) =>
  `word error ${(100 * r.wer).toFixed(1)}%, whole sequence right ${(100 * r.exact).toFixed(0)}%, words that are right ${(100 * r.precision).toFixed(0)}%, words per sign ${r.perSign.toFixed(2)}`

const tried: { options: Partial<CaptionOptions>; result: ReturnType<typeof score> }[] = []
for (const stable of [1, 2, 3, 4, 5])
  for (const extra of [0, 1, 2, 3])
  for (const minConfidence of [0.15, 0.2, 0.3, 0.4, 0.5, 0.6])
    for (const minMargin of [0, 0.05, 0.1, 0.2, 0.3])
      for (const restAfter of [2, 3, 5]) {
        const options = { stable, within: stable + extra, minConfidence, minMargin, restAfter }
        tried.push({ options, result: score(seen, options) })
      }
tried.sort((a, b) => a.result.wer - b.result.wer || b.result.exact - a.result.exact)

console.log(`${seen.length} tuning sequences (${seen.reduce((n, s) => n + s.signs.length, 0)} signs), ${unseen.length} held-out (${unseen.reduce((n, s) => n + s.signs.length, 0)} signs); ${tried.length} settings tried`)
console.log('\nbest five on the tuning set:')
for (const t of tried.slice(0, 5)) console.log(' ', JSON.stringify(t.options), '->', fmt(t.result))
const best = tried[0].options
console.log('\nheld-out set:')
console.log('  best settings  ', JSON.stringify(best), '->', fmt(score(unseen, best)))
console.log('  current default', JSON.stringify(DEFAULT_CAPTIONS), '->', fmt(score(unseen, DEFAULT_CAPTIONS)))
for (const pause of [0, 400, 800]) {
  const part = unseen.filter((s) => s.pause_ms === pause)
  if (part.length) console.log(`  best settings, ${pause ? `${pause} ms pauses` : 'no pauses'} (${part.length}):`, fmt(score(part, best)))
}

// How the words look on screen with the best settings: a word under `sureConfidence` is shown as a guess (blurred, with
// its alternatives). Good: right words shown plainly, wrong words shown as guesses. And when a word is wrong, how often
// one of its alternatives is a sign that was really signed (then one tap fixes it).
const words: { word: Word; right: boolean; fixable: boolean }[] = []
for (const s of unseen) {
  for (const word of captionAll(s.results, best)) {
    const key = word.sign_id ?? word.label
    words.push({ word, right: s.signs.includes(key), fixable: word.alternatives.some((a) => s.signs.includes(a.sign_id ?? a.label)) })
  }
}
const wrong = words.filter((w) => !w.right)
console.log(`\non screen, held-out set (${words.length} words, ${wrong.length} wrong; a wrong word's alternatives include a signed sign ${(100 * wrong.filter((w) => w.fixable).length / Math.max(wrong.length, 1)).toFixed(0)}% of the time):`)
for (const sure of [0.4, 0.5, 0.6, 0.7, 0.8]) {
  const rightPlain = words.filter((w) => w.right && w.word.confidence >= sure).length / Math.max(words.filter((w) => w.right).length, 1)
  const wrongGuess = wrong.filter((w) => w.word.confidence < sure).length / Math.max(wrong.length, 1)
  console.log(`  shown as a guess below ${sure}: right words shown plainly ${(100 * rightPlain).toFixed(0)}%, wrong words shown as guesses ${(100 * wrongGuess).toFixed(0)}%`)
}
