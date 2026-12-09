import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { startModelStatus, useModelStatus } from '../../app/modelStatusStore'
import { useSettings } from '../../app/settingsStore'
import { captionAll } from '../../core/captions'
import { MODEL_URL } from '../../core/config'
import { transcribe, TranscribeError } from '../../core/transcribe'
import { Button } from '../../ui/Button'
import { PageTitle } from '../../ui/PageTitle'
import { Panel } from '../../ui/Panel'
import { useToast } from '../../ui/toastStore'
import { extractFromVideo, MAX_SECONDS } from './extract'
import { createTracker } from './holistic'
import { TranslateTabs } from './TranslateTabs'
import { WordChips } from './WordChips'
import { sentenceOf, toSrt, useWordList } from './words'

type Step = 'choose' | 'ready' | 'reading' | 'sending' | 'done' | 'error'

// A video of someone signing becomes a transcript with times. The video is read here, on this device: only the
// positions of the hands and body go to the translator, never the video. The words come out the same way as live
// (the caption engine), each with the time it was signed, and can be fixed, copied or saved as subtitles.
export default function UploadPage() {
  const { t } = useTranslation()
  const model = useModelStatus()
  useEffect(() => startModelStatus(), [])
  const leftHanded = useSettings((s) => s.handedness === 'left')
  const show = useToast((s) => s.show)
  const video = useRef<HTMLVideoElement>(null)
  const [file, setFile] = useState<{ name: string; url: string } | null>(null)
  const [step, setStep] = useState<Step>('choose')
  const [progress, setProgress] = useState(0)
  const [problem, setProblem] = useState('')
  const list = useWordList()
  const stopper = useRef<AbortController | null>(null)

  useEffect(() => () => stopper.current?.abort(), [])
  useEffect(() => () => (file ? URL.revokeObjectURL(file.url) : undefined), [file])

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    if (!chosen) return
    stopper.current?.abort()
    list.clear()
    setProblem('')
    setFile({ name: chosen.name, url: URL.createObjectURL(chosen) })
    setStep('ready')
  }

  const run = async () => {
    const element = video.current
    if (!element) return
    if (!Number.isFinite(element.duration) || element.duration <= 0) return fail(t('upload.unreadable'))
    if (element.duration > MAX_SECONDS) return fail(t('upload.tooLong', { minutes: MAX_SECONDS / 60 }))
    const controller = new AbortController()
    stopper.current = controller
    list.clear()
    setProgress(0)
    setStep('reading')
    try {
      element.pause()
      const tracker = await createTracker()
      const { times, frames } = await extractFromVideo(element, tracker, leftHanded, setProgress, controller.signal)
      void tracker.close()
      setStep('sending')
      const result = await transcribe(MODEL_URL, times, frames, controller.signal)
      list.set(captionAll(result.results))
      setStep('done')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return setStep('ready')
      fail(error instanceof TranscribeError ? t('upload.serverError', { reason: error.message }) : t('upload.failed'))
    }
  }

  function fail(message: string) {
    setProblem(message)
    setStep('error')
  }

  const seek = (ms: number) => {
    const element = video.current
    if (!element) return
    element.currentTime = ms / 1000
    void element.play()
  }

  const download = () => {
    const blob = new Blob([toSrt(list.words)], { type: 'application/x-subrip' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${(file?.name ?? 'signing').replace(/\.[^.]+$/, '')}.srt`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const sentence = sentenceOf(list.words)
  const busy = step === 'reading' || step === 'sending'

  return (
    <div className="inner">
      <PageTitle title={t('translate.uploadTab')} />
      <h1 className="section-title">{t('pages.translate')}</h1>
      <TranslateTabs />
      {model.state === 'stub' && <p className="banner">{t('translate.demo')}</p>}
      {model.state === 'unavailable' && <p className="banner">{t('translate.unavailable')}</p>}

      <div className="translate">
        <div>
          <div className="stage-frame translate-stage upload-stage">
            {file ? <video ref={video} className="upload-video" src={file.url} controls playsInline preload="auto" aria-label={file.name} /> : <p className="upload-empty">{t('upload.intro')}</p>}
          </div>
          <div className="row controls">
            <label className="btn">
              {file ? t('upload.another') : t('upload.choose')}
              <input type="file" accept="video/*" className="sr-only" onChange={choose} disabled={busy} />
            </label>
            {file && !busy && (
              <Button variant="primary" onClick={() => void run()}>
                {step === 'done' ? t('upload.again') : t('upload.make')}
              </Button>
            )}
            {busy && <Button onClick={() => stopper.current?.abort()}>{t('upload.stop')}</Button>}
          </div>
          <p className="note">{t('upload.privacy')}</p>
        </div>

        <Panel className="convo">
          <h2 className="panel-heading">{t('upload.transcript')}</h2>
          <p className="upload-step" role="status">
            {step === 'reading' && t('upload.reading', { percent: Math.round(progress * 100) })}
            {step === 'sending' && t('upload.sending')}
            {step === 'error' && problem}
            {step === 'done' && t('upload.done', { count: list.words.length })}
          </p>
          {step === 'reading' && <progress className="upload-progress" value={progress} max={1} />}
          {(step === 'done' || list.words.length > 0) && (
            <>
              <WordChips list={list} onSeek={seek} />
              <p className="sentence">{sentence || '…'}</p>
              <div className="row">
                <Button disabled={!sentence} onClick={() => void navigator.clipboard?.writeText(sentence).then(() => show(t('translate.copied')))}>
                  {t('translate.copy')}
                </Button>
                <Button disabled={!list.words.length} onClick={download}>
                  {t('upload.subtitles')}
                </Button>
              </div>
            </>
          )}
        </Panel>
      </div>
    </div>
  )
}
