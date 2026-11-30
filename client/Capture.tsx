import { useEffect, useRef, useState } from 'react'
import { message } from './api.ts'

interface Props {
  configured: boolean
  busy: boolean
  process: (clip: File) => Promise<void>
  notify: (s: string) => void
}

export function Capture({ configured, busy, process: processAudio, notify }: Props) {
  const [clip, setClip] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  const [seconds, setSeconds] = useState<number | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [micLevel, setMicLevel] = useState<number[]>(Array(18).fill(4))
  const [permissionError, setPermissionError] = useState('')

  const recorder = useRef<MediaRecorder | null>(null)
  const microphone = useRef<MediaStream | null>(null)
  const audioContext = useRef<AudioContext | null>(null)
  const animFrame = useRef<number | null>(null)
  const mounted = useRef(true)
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearInterval(timer.current)
      if (animFrame.current) cancelAnimationFrame(animFrame.current)
      if (audioContext.current && audioContext.current.state !== 'closed') {
        void audioContext.current.close().catch(() => {})
      }
      if (recorder.current?.state === 'recording') {
        recorder.current.onstop = null
        recorder.current.stop()
      }
      microphone.current?.getTracks().forEach(t => t.stop())
    }
  }, [])

  useEffect(() => {
    const src = clip ? URL.createObjectURL(clip) : ''
    setUrl(src)
    return () => {
      if (src) URL.revokeObjectURL(src)
    }
  }, [clip])

  const stopAudioAnalysis = () => {
    if (animFrame.current) {
      cancelAnimationFrame(animFrame.current)
      animFrame.current = null
    }
    if (audioContext.current && audioContext.current.state !== 'closed') {
      void audioContext.current.close().catch(() => {})
      audioContext.current = null
    }
    setMicLevel(Array(18).fill(4))
  }

  const startAudioAnalysis = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new AudioCtx()
      audioContext.current = ctx
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.6
      source.connect(analyser)

      const bufferLength = analyser.frequencyBinCount
      const dataArray = new Uint8Array(bufferLength)

      const renderMeter = () => {
        if (!mounted.current) return
        analyser.getByteFrequencyData(dataArray)
        // Sample 18 frequency points to drive real level bars
        const bars: number[] = []
        const step = Math.max(1, Math.floor(bufferLength / 18))
        for (let i = 0; i < 18; i++) {
          const val = dataArray[i * step] || 0
          // scale to height between 4px and 36px
          const barHeight = Math.max(4, Math.round((val / 255) * 36))
          bars.push(barHeight)
        }
        setMicLevel(bars)
        animFrame.current = requestAnimationFrame(renderMeter)
      }
      animFrame.current = requestAnimationFrame(renderMeter)
    } catch {
      // If Web Audio API is restricted, level meter rests gracefully
      setMicLevel(Array(18).fill(6))
    }
  }

  async function record() {
    setPermissionError('')
    if (recorder.current?.state === 'recording') {
      recorder.current.stop()
      stopAudioAnalysis()
      return
    }

    setWaiting(true)
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw Error('Use localhost or HTTPS with microphone access, or upload audio below.')
      }

      const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (!mounted.current) {
        mic.getTracks().forEach(t => t.stop())
        return
      }

      microphone.current = mic
      startAudioAnalysis(mic)

      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t =>
        MediaRecorder.isTypeSupported(t)
      )
      const rec = new MediaRecorder(mic, { mimeType, audioBitsPerSecond: 32000 })
      recorder.current = rec
      const parts: Blob[] = []

      rec.ondataavailable = e => {
        if (e.data.size) parts.push(e.data)
      }

      rec.onstop = () => {
        mic.getTracks().forEach(t => t.stop())
        stopAudioAnalysis()
        clearInterval(timer.current)
        if (!mounted.current) return
        const ext = rec.mimeType.includes('mp4') ? 'm4a' : rec.mimeType.includes('ogg') ? 'ogg' : 'webm'
        setClip(new File(parts, 'dictation.' + ext, { type: rec.mimeType }))
        setSeconds(null)
      }

      rec.start(200)
      setClip(null)
      setSeconds(0)

      const start = Date.now()
      timer.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - start) / 1000)
        setSeconds(elapsed)
        if (elapsed >= 29 && rec.state === 'recording') {
          rec.stop()
        }
      }, 200)
    } catch (e) {
      stopAudioAnalysis()
      microphone.current?.getTracks().forEach(t => t.stop())
      const errMsg = message(e)
      setPermissionError(errMsg)
      notify(errMsg)
    } finally {
      if (mounted.current) setWaiting(false)
    }
  }

  const isRecording = seconds !== null
  const formattedTime = seconds !== null ? `00:${seconds.toString().padStart(2, '0')}` : '00:00'

  return (
    <section className="rounded-xl border border-paper-border bg-paper-card p-6 shadow-sm transition-all duration-200">
      <div className="flex items-center justify-between border-b border-paper-border pb-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold tracking-wider text-ink-muted uppercase">
            Dictation Capture
          </span>
          {isRecording && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-record-red">
              <span className="h-2 w-2 rounded-full bg-record-red recording-pulse" />
              Recording live
            </span>
          )}
        </div>
        <span className="font-mono text-xs text-ink-muted">Max 29s · 32 kbps</span>
      </div>

      <div className="mt-4">
        <h2 className="font-serif text-2xl font-normal text-ink tracking-tight">Record operative note</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Speak clearly into your microphone or upload a pre-recorded dictation (audio under 10 MB).
        </p>
      </div>

      {/* Permission or Device Error recovery */}
      {permissionError && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/60 p-3 text-xs text-red-900">
          <div className="flex items-center gap-2">
            <svg className="h-4 w-4 shrink-0 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>{permissionError}</span>
          </div>
          <button
            type="button"
            onClick={record}
            className="rounded border border-red-300 bg-white px-2.5 py-1 font-sans text-xs font-medium text-red-900 hover:bg-red-100"
          >
            Retry access
          </button>
        </div>
      )}

      {/* Live Level Meter & Timer Bar (driven ONLY by real input) */}
      {isRecording && (
        <div className="mt-5 rounded-lg border border-paper-border bg-paper p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-record-red recording-pulse" />
              <span className="font-mono text-xs uppercase tracking-wider text-ink-muted">Input Signal</span>
            </div>
            <div className="font-mono text-base font-semibold text-ink">
              {formattedTime} <span className="text-xs text-ink-subtle">/ 00:29</span>
            </div>
          </div>

          {/* Genuine level bars driven by AnalyserNode frequency data */}
          <div className="mt-3 flex h-10 items-center justify-center gap-1.5 rounded bg-paper-subtle/80 px-4">
            {micLevel.map((height, i) => (
              <span
                key={i}
                className="w-1.5 rounded-full transition-all duration-75"
                style={{
                  height: `${height}px`,
                  backgroundColor: `rgba(201, 59, 59, ${Math.max(0.35, height / 36)})`,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Action Controls */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy || waiting}
          onClick={record}
          className={`min-h-[44px] px-5 text-sm font-medium rounded-lg shadow-sm transition-all duration-150 inline-flex items-center gap-2 ${
            isRecording
              ? 'border border-record-red bg-record-red text-white hover:bg-red-700'
              : 'border border-indigo-deep bg-indigo-deep text-white hover:bg-indigo-hover'
          }`}
        >
          {isRecording ? (
            <>
              <svg className="h-4 w-4 fill-current shrink-0" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              <span>Stop ({seconds}s)</span>
            </>
          ) : (
            <>
              <span className="h-2 w-2 rounded-full bg-record-red shrink-0" />
              <span>Start recording</span>
            </>
          )}
        </button>

        <label
          className={`button min-h-[44px] rounded-lg border border-paper-border bg-white px-4 text-sm text-ink hover:bg-paper-subtle ${
            busy || waiting || isRecording ? 'pointer-events-none opacity-50' : ''
          }`}
        >
          <svg className="h-4 w-4 text-ink-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          <span>Upload audio</span>
          <input
            type="file"
            className="sr-only"
            accept="audio/*,.webm,.wav,.mp4,.m4a"
            disabled={busy || waiting || isRecording}
            onChange={e => {
              const file = e.target.files?.[0]
              if (file && file.size < 10 * 1024 * 1024) {
                setClip(file)
                setPermissionError('')
              } else if (file) {
                notify('Audio file must be smaller than 10 MB.')
              }
            }}
          />
        </label>
      </div>

      {/* Review & Submit Clip */}
      {clip && url && (
        <div className="mt-5 rounded-lg border border-paper-border bg-paper p-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="font-mono">
              Ready: {clip.name} ({(clip.size / 1024).toFixed(0)} KB)
            </span>
            <button
              type="button"
              onClick={() => {
                setClip(null)
                setUrl('')
              }}
              className="text-ink-muted hover:text-ink underline text-xs"
              disabled={busy}
            >
              Discard audio
            </button>
          </div>

          <div className="mt-3">
            <audio src={url} controls className="w-full" />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="min-h-[44px] rounded-lg border border-indigo-deep bg-indigo-deep px-5 text-sm font-medium text-white shadow-sm hover:bg-indigo-hover inline-flex items-center gap-2"
              disabled={!configured || busy}
              onClick={() => processAudio(clip)}
            >
              {busy ? (
                <>
                  <svg className="h-4 w-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span>Gemini transcribing &amp; drafting…</span>
                </>
              ) : (
                <>
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  <span>Transcribe &amp; generate draft</span>
                </>
              )}
            </button>
            {!configured && (
              <p className="text-xs text-ink-muted">
                Add your <code className="font-mono font-medium text-ink">GEMINI_API_KEY</code> to enable live audio processing.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
