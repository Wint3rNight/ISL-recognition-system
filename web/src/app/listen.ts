// Speech to text with the browser's own recogniser, for the hearing person's reply. Chrome, Edge and Safari have it;
// Firefox doesn't, so the page offers typing instead.

interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
  start(): void
  stop(): void
}

type RecognitionClass = new () => Recognition

function recognitionClass(): RecognitionClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function canListen(): boolean {
  return typeof window !== 'undefined' && recognitionClass() !== undefined
}

// Listens until the speaker stops. `onText` gets the words so far (they firm up as it goes); `onDone` runs at the end
// with an error name if it failed ("not-allowed" when the microphone was refused). Returns a function that stops it.
export function listen(language: 'en' | 'hi', onText: (text: string) => void, onDone: (error?: string) => void): () => void {
  const Recognition = recognitionClass()
  if (!Recognition) {
    onDone('unsupported')
    return () => undefined
  }
  const recognition = new Recognition()
  recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN'
  recognition.interimResults = true
  recognition.continuous = false
  let failed: string | undefined
  recognition.onresult = (event) => onText(Array.from(event.results, (r) => r[0].transcript).join(''))
  recognition.onerror = (event) => (failed = event.error)
  recognition.onend = () => onDone(failed)
  recognition.start()
  return () => recognition.stop()
}
