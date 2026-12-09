import { useCallback, useState } from 'react'

import type { Candidate, Word } from '../../core/captions'

const keyOf = (c: Candidate) => c.sign_id ?? c.label

// The words on screen, for live signing and for an uploaded video's transcript: add as they're recognised, swap one for
// an alternative (the old word joins the alternatives, so a choice can be undone), remove one, or clear them all.
export function useWordList() {
  const [words, setWords] = useState<Word[]>([])
  const add = useCallback((word: Word) => setWords((all) => [...all, word]), [])
  const set = useCallback((all: Word[]) => setWords(all), [])
  const replace = useCallback((id: number, choice: Candidate) => {
    setWords((all) =>
      all.map((w) =>
        w.id === id
          ? { ...w, sign_id: choice.sign_id, label: choice.label, confidence: choice.confidence, sure: true, alternatives: [{ sign_id: w.sign_id, label: w.label, confidence: w.confidence }, ...w.alternatives.filter((a) => keyOf(a) !== keyOf(choice))] }
          : w,
      ),
    )
  }, [])
  const remove = useCallback((id: number) => setWords((all) => all.filter((w) => w.id !== id)), [])
  const clear = useCallback(() => setWords([]), [])
  return { words, add, set, replace, remove, clear }
}

export type WordList = ReturnType<typeof useWordList>

// The words read as a sentence, with a capital and a full stop. Sign language grammar differs from English, so this is
// a plain reading of the signs in order, not a translation into fluent English.
export function sentenceOf(words: Word[]): string {
  if (!words.length) return ''
  const text = words.map((w) => w.label.toLowerCase()).join(' ')
  return text[0].toUpperCase() + text.slice(1) + '.'
}

// 83500 ms -> "1:23"
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// The words as subtitles (an .srt file): each word on screen from when it was signed until the next one starts.
export function toSrt(words: Word[]): string {
  const stamp = (ms: number) => {
    const h = Math.floor(ms / 3_600_000)
    const m = Math.floor(ms / 60_000) % 60
    const s = Math.floor(ms / 1000) % 60
    const pad = (n: number, w = 2) => String(n).padStart(w, '0')
    return `${pad(h)}:${pad(m)}:${pad(s)},${pad(Math.floor(ms % 1000), 3)}`
  }
  return words
    .map((w, i) => {
      const end = Math.max(w.end_ms, i + 1 < words.length ? Math.min(words[i + 1].start_ms, w.end_ms + 2000) : w.end_ms)
      return `${i + 1}\n${stamp(w.start_ms)} --> ${stamp(end)}\n${w.label}\n`
    })
    .join('\n')
}
