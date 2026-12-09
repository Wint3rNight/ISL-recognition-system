import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { canListen, listen } from '../../app/listen'
import { startModelStatus, useModelStatus } from '../../app/modelStatusStore'
import { useSettings } from '../../app/settingsStore'
import { canSpeak, speak } from '../../app/speech'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { PageTitle } from '../../ui/PageTitle'
import { Panel } from '../../ui/Panel'
import { useToast } from '../../ui/toastStore'
import { useLive } from './useLive'
import { WordChips } from './WordChips'
import { sentenceOf, useWordList, type WordList } from './words'
import { TranslateTabs } from './TranslateTabs'

// The live translator. Left: the camera picture (mirrored, like a mirror) with the tracked hands drawn on it. Right:
// the words the model recognised, as chips that can be swapped for an alternative or removed, the sentence they make,
// and the other person's reply, typed or spoken, shown big.
export default function TranslatePage() {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const list = useWordList()
  const live = useLive(video, overlay, list.add)
  const model = useModelStatus()
  useEffect(() => startModelStatus(), [])

  return (
    <div className="inner">
      <PageTitle title={t('pages.translate')} />
      <h1 className="section-title">{t('pages.translate')}</h1>
      <TranslateTabs />
      {model.state === 'stub' && <p className="banner">{t('translate.demo')}</p>}
      {model.state === 'unavailable' && <p className="banner">{t('translate.unavailable')}</p>}
      {live.stream === 'refused' && <p className="banner">{t('translate.refused', { reason: live.refusal ?? '' })}</p>}

      <div className="translate">
        <div>
          <div className="stage-frame translate-stage">
            <video ref={video} className="cam-video" muted playsInline aria-label={t('translate.cameraLabel')} />
            <canvas ref={overlay} className="cam-overlay" aria-hidden="true" />
            {live.camera === 'live' && <p className="status">{statusLine(t, live.stream, live.handsSeen, live.framed, live.latest)}</p>}
            {live.camera !== 'live' && (
              <div className="cam-start">
                <p>{t(`translate.camera.${live.camera}`)}</p>
                {(live.camera === 'idle' || live.camera === 'denied' || live.camera === 'failed') && (
                  <Button variant="primary" onClick={() => void live.start()}>
                    {live.camera === 'idle' ? t('translate.start') : t('translate.retry')}
                  </Button>
                )}
              </div>
            )}
          </div>
          <div className="row controls">
            {live.camera === 'live' && <Button onClick={live.stop}>{t('translate.stop')}</Button>}
          </div>
          <p className="note">{t('translate.privacy')}</p>
          <p className="note">{t('translate.tip')}</p>
        </div>

        <div className="grid gap-6">
          <Signed list={list} />
          <Reply />
        </div>
      </div>
    </div>
  )
}

type T = ReturnType<typeof useTranslation>['t']

function statusLine(t: T, stream: string, handsSeen: boolean, framed: boolean, latest: ReturnType<typeof useLive>['latest']): string {
  if (stream === 'connecting' || stream === 'retrying') return t('translate.connecting')
  if (!framed) return t('translate.moveBack')
  if (!handsSeen) return t('translate.noHands')
  const top = latest?.candidates[0]
  if (!top) return t('translate.watching')
  // a guess the model isn't sure of is shown with a question mark
  return t('translate.seeing', { label: latest?.status === 'ok' ? top.label : `${top.label}?` })
}

// What was signed: the word chips, the sentence they make, and buttons to say it, copy it or clear it.
function Signed({ list }: { list: WordList }) {
  const { t } = useTranslation()
  const show = useToast((s) => s.show)
  const sentence = sentenceOf(list.words)
  return (
    <Panel className="convo">
      <h2 className="panel-heading">{t('translate.signed')}</h2>
      <WordChips list={list} />
      <p className="sentence">{sentence || '…'}</p>
      <div className="row">
        {canSpeak() && (
          <Button variant="primary" disabled={!sentence} onClick={() => speak(sentence, 'en')}>
            {t('translate.speak')}
          </Button>
        )}
        <Button disabled={!sentence} onClick={() => void navigator.clipboard?.writeText(sentence).then(() => show(t('translate.copied')))}>
          {t('translate.copy')}
        </Button>
        <Button disabled={!list.words.length} onClick={list.clear}>
          {t('translate.clear')}
        </Button>
      </div>
    </Panel>
  )
}

// The other person's reply: typed, or spoken into the microphone where the browser can turn speech into text, then
// shown big for the Deaf person to read.
function Reply() {
  const { t } = useTranslation()
  const language = useSettings((s) => s.language)
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [big, setBig] = useState(false)
  const stopListening = useRef<(() => void) | null>(null)

  const toggleListening = () => {
    if (listening) {
      stopListening.current?.()
      return
    }
    setProblem(null)
    setListening(true)
    stopListening.current = listen(language, setText, (error) => {
      setListening(false)
      if (error && error !== 'no-speech' && error !== 'aborted') setProblem(error === 'not-allowed' ? t('translate.micDenied') : t('translate.micFailed'))
    })
  }

  return (
    <Panel className="convo">
      <h2 className="panel-heading">{t('translate.reply')}</h2>
      <label htmlFor="reply" className="sr-only">
        {t('translate.replyLabel')}
      </label>
      <textarea id="reply" className="reply-box" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('translate.replyPlaceholder')} />
      {problem && <p className="m-0 mt-2">{problem}</p>}
      <div className="row mt-3">
        {canListen() && (
          <Button onClick={toggleListening} pressed={listening}>
            {listening ? t('translate.listening') : t('translate.listen')}
          </Button>
        )}
        <Button variant="primary" disabled={!text.trim()} onClick={() => setBig(true)}>
          {t('translate.showBig')}
        </Button>
        <Button disabled={!text} onClick={() => setText('')}>
          {t('translate.clear')}
        </Button>
      </div>
      <Dialog open={big} onClose={() => setBig(false)} label={t('translate.reply')} className="shown shown-reply">
        <p className="shown-text">{text}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setBig(false)}>{t('close')}</Button>
        </div>
      </Dialog>
    </Panel>
  )
}
