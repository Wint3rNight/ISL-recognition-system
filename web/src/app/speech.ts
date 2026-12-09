// Reads text aloud with the browser's own voices. Hindi text uses a Hindi voice when the device has one.

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function speak(text: string, language: 'en' | 'hi' = 'en'): void {
  if (!canSpeak()) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = language === 'hi' ? 'hi-IN' : 'en-IN'
  window.speechSynthesis.speak(utterance)
}
