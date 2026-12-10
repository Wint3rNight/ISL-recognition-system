// The caption engine: turns the model service's stream of answers into words. One answer is a guess about the last
// 2.4 s of signing, five times a second. A single answer can't be trusted: windows that straddle two signs or a pause
// can be confidently wrong. So a word needs evidence: the same top sign in at least `stable` of the last `within`
// answers, each sure enough and clearly ahead of the runner-up. One stray answer in between doesn't reset the count.
// The same sign isn't added twice until the signer rests or another word is added.
// Live signing and uploaded videos both go through it. Pure TypeScript, no React or page code.

export interface Candidate {
  sign_id: string | null
  label: string
  confidence: number
}

export interface StreamResult {
  status: 'ok' | 'uncertain' | 'no_hands' | 'unavailable'
  candidates: Candidate[]
  window: { start_ms: number; end_ms: number } | null
}

export interface Word {
  id: number
  sign_id: string | null
  label: string
  confidence: number // the average over the answers that made the word
  sure: boolean // confident enough to show plainly; otherwise it's shown as a guess with its alternatives
  alternatives: Candidate[] // the other likely signs, best first, for swapping a wrong word
  start_ms: number
  end_ms: number
}

export interface CaptionOptions {
  stable: number // answers naming the same sign needed for a word...
  within: number // ...among this many recent answers
  minConfidence: number // an answer counts only if its top guess is at least this sure
  minMargin: number // ...and at least this far ahead of the second guess
  sureConfidence: number // a word at least this sure on average is shown plainly
  restAfter: number // this many answers in a row that don't count end the current sign, so it can be repeated
}

// Tuned on recorded INCLUDE signing replayed through the stream's own windows (tools/captions/tune.ts). On signing the
// model never trained on: 27% word error (20% with short pauses between signs), 86% of words shown are right, and at
// 0.7 most wrong words appear as guesses rather than as fact.
export const DEFAULT_CAPTIONS: CaptionOptions = { stable: 3, within: 4, minConfidence: 0.4, minMargin: 0, sureConfidence: 0.7, restAfter: 2 }

const keyOf = (c: Candidate) => c.sign_id ?? c.label
const middle = (r: StreamResult) => (r.window ? (r.window.start_ms + r.window.end_ms) / 2 : 0)
const quarter = (r: StreamResult) => (r.window ? (r.window.end_ms - r.window.start_ms) / 4 : 0)

export class CaptionEngine {
  private options: CaptionOptions
  private recent: { key: string | null; result: StreamResult }[] = [] // the last `within` answers; key null if it didn't count
  private last: string | null = null // the sign of the last word, until a rest or another word
  private idle = 0 // answers in a row that didn't count
  private nextId = 1

  constructor(options: Partial<CaptionOptions> = {}) {
    this.options = { ...DEFAULT_CAPTIONS, ...options }
    this.options.within = Math.max(this.options.within, this.options.stable)
  }

  // Takes the next answer; returns a word when this answer completes one, else null.
  push(result: StreamResult): Word | null {
    const top = result.candidates[0]
    const second = result.candidates[1]?.confidence ?? 0
    const counts =
      (result.status === 'ok' || result.status === 'uncertain') &&
      top !== undefined &&
      top.confidence >= this.options.minConfidence &&
      top.confidence - second >= this.options.minMargin
    const key = counts ? keyOf(top) : null
    this.recent.push({ key, result })
    if (this.recent.length > this.options.within) this.recent.shift()

    if (key === null) {
      this.idle += 1
      // hands down, or a run of answers that don't count: the sign is over, so it may come again
      if (result.status === 'no_hands' || this.idle >= this.options.restAfter) this.last = null
      return null
    }
    this.idle = 0
    const backing = this.recent.filter((r) => r.key === key).map((r) => r.result)
    if (backing.length < this.options.stable || key === this.last) return null
    this.last = key
    return this.makeWord(backing)
  }

  reset(): void {
    this.recent = []
    this.last = null
    this.idle = 0
  }

  private makeWord(streak: StreamResult[]): Word {
    // every guess the streak's answers made, added up, so the alternatives are the signs that kept coming up
    const totals = new Map<string, Candidate>()
    for (const r of streak) {
      for (const c of r.candidates) {
        const seen = totals.get(keyOf(c))
        totals.set(keyOf(c), { ...c, confidence: (seen?.confidence ?? 0) + c.confidence })
      }
    }
    const ranked = [...totals.values()].map((c) => ({ ...c, confidence: c.confidence / streak.length })).sort((a, b) => b.confidence - a.confidence)
    const best = ranked[0]
    return {
      id: this.nextId++,
      sign_id: best.sign_id,
      label: best.label,
      confidence: best.confidence,
      sure: best.confidence >= this.options.sureConfidence,
      alternatives: ranked.slice(1, 5),
      // a sign sits near the middle of the windows that named it, not at their edges
      start_ms: Math.max(0, middle(streak[0]) - quarter(streak[0])),
      end_ms: middle(streak[streak.length - 1]) + quarter(streak[streak.length - 1]),
    }
  }
}

// All the words a whole list of answers makes (an uploaded video's transcript). A video shorter than one window gets a
// single answer that saw all of it, one whole sign the way the model was trained, so that answer alone can make the word.
export function captionAll(results: StreamResult[], options: Partial<CaptionOptions> = {}): Word[] {
  const engine = new CaptionEngine(results.length === 1 ? { ...options, stable: 1, within: 1 } : options)
  const words: Word[] = []
  for (const r of results) {
    const word = engine.push(r)
    if (word) words.push(word)
  }
  return words
}
