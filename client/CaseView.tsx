import { useEffect, useRef, useState } from 'react'
import { fieldNames, fields } from '../shared/clinical.ts'
import type { CaseDetail, Field } from '../shared/clinical.ts'
import { Capture } from './Capture.tsx'
import { api, json, message } from './api.ts'

interface Props {
  value: CaseDetail
  configured: boolean
  update: (c: CaseDetail) => void
  notify: (s: string) => void
}

function values(c: CaseDetail): Record<Field, string> {
  return Object.fromEntries(
    fieldNames.map(k => [k, c.report ? [c.report[k]].flat().join('\n') : ''])
  ) as Record<Field, string>
}

export function CaseView({ value: c, configured, update, notify }: Props) {
  const [edits, setEdits] = useState<Record<Field, string>>(() => values(c))
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [activeTab, setActiveTab] = useState<'document' | 'source'>('document')
  const [activeEvidence, setActiveEvidence] = useState<string | null>(null)
  const [flashSaved, setFlashSaved] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmApprove, setConfirmApprove] = useState(false)
  const [copiedField, setCopiedField] = useState<string | null>(null)

  const transcriptRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setEdits(values(c))
    setDirty(false)
    setActionError(null)
    setConfirmApprove(false)
  }, [c])

  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])

  const isApproved = Boolean(c.approved)
  const isDraftReady = Boolean(c.report)
  const caseStatusLabel = isApproved ? 'Approved' : isDraftReady ? 'In review' : 'Recording'

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        if (!isApproved && !busy && isDraftReady) {
          void save(false)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isApproved, busy, isDraftReady, edits, c.revision])

  const base = 'cases/' + c.id

  async function process(clip?: File) {
    setBusy(true)
    setActionError(null)
    try {
      const body = new FormData()
      if (clip) body.set('audio', clip)
      const updated = await api<CaseDetail>(base + '/notes/process', {
        method: 'POST',
        body: clip ? body : undefined,
      })
      update(updated)
      notify('Draft generated and ready for review.')
      setFlashSaved(true)
      setTimeout(() => setFlashSaved(false), 800)
    } catch (e) {
      try {
        update(await api<CaseDetail>(base))
      } catch {
        /* Keep the last loaded case when disconnected. */
      }
      const errMsg = message(e)
      setActionError(errMsg)
      notify(errMsg)
    } finally {
      setBusy(false)
    }
  }

  async function save(approve: boolean) {
    setBusy(true)
    setActionError(null)
    setConfirmApprove(false)
    const report = Object.fromEntries(
      fieldNames.map(k => [
        k,
        k === 'procedure'
          ? edits[k].trim()
          : edits[k]
              .split('\n')
              .map(item => item.trim())
              .filter(Boolean),
      ])
    )
    try {
      const updated = await api<CaseDetail>(
        base + (approve ? '/approve' : '/report'),
        json(approve ? 'POST' : 'PUT', { revision: c.revision, report })
      )
      update(updated)
      setDirty(false)
      notify(approve ? 'Report approved and locked.' : 'Draft successfully saved.')
      setFlashSaved(true)
      setTimeout(() => setFlashSaved(false), 800)
    } catch (e) {
      const errMsg = message(e)
      setActionError(errMsg)
      notify(errMsg)
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    setBusy(true)
    setActionError(null)
    try {
      const r = await fetch('/api/' + base + '/report.pdf')
      if (!r.ok) {
        const data = await r.json()
        throw Error(data.error || 'Unable to download report PDF.')
      }
      const url = URL.createObjectURL(await r.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'clinote-case-' + c.id + '.pdf'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (e) {
      const errMsg = message(e)
      setActionError(errMsg)
      notify(errMsg)
    } finally {
      setBusy(false)
    }
  }

  // Highlight and scroll to evidence in raw transcript
  const jumpToEvidence = (phrase: string) => {
    const trimmed = phrase.trim()
    if (!trimmed) return
    setActiveEvidence(trimmed)
    setActiveTab('source')
    setTimeout(() => {
      if (transcriptRef.current) {
        const highlighted = transcriptRef.current.querySelector('.evidence-match')
        if (highlighted) {
          highlighted.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
    }, 150)
  }

  // Render highlighted transcript
  const renderHighlightedTranscript = () => {
    if (!c.transcript) {
      return (
        <span className="italic text-ink-subtle">
          Raw dictation transcript will appear here after Gemini transcription.
        </span>
      )
    }

    if (!activeEvidence) {
      return <span>{c.transcript}</span>
    }

    const lowerTranscript = c.transcript.toLowerCase()
    const lowerPhrase = activeEvidence.toLowerCase()
    const index = lowerTranscript.indexOf(lowerPhrase)

    if (index === -1) {
      return <span>{c.transcript}</span>
    }

    const before = c.transcript.slice(0, index)
    const match = c.transcript.slice(index, index + activeEvidence.length)
    const after = c.transcript.slice(index + activeEvidence.length)

    return (
      <span>
        {before}
        <mark className="evidence-match rounded bg-[#F8E3A1] px-1 py-0.5 text-ink font-semibold ring-2 ring-[#E0C068] transition-all duration-200">
          {match}
        </mark>
        {after}
      </span>
    )
  }

  return (
    <div className="space-y-6">
      {/* Editorial Navigation & Case Header */}
      <nav aria-label="Breadcrumb" className="flex items-center justify-between border-b border-paper-border pb-4">
        <a
          href="#"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          <span>Case overview</span>
        </a>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-ink-muted">Case ID: {c.id.slice(0, 8)}</span>
          <span className="text-paper-rule">|</span>
          <span className="font-mono text-xs text-ink-muted">Rev. {c.revision}</span>
        </div>
      </nav>

      {/* Case Header Banner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {c.demo ? 'Teaching Casebook (Sample)' : 'Operative Casebook'}
            </span>
          </div>
          <h1 className="mt-1 font-serif text-3xl font-normal tracking-tight text-ink sm:text-4xl">
            {c.title}
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-medium ${
              isApproved
                ? 'bg-[#DEF1E5] text-[#1E5D42]'
                : isDraftReady
                ? 'bg-indigo-tint text-indigo-deep border border-indigo-border'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isApproved ? 'bg-[#2E8B62]' : isDraftReady ? 'bg-indigo-deep' : 'bg-amber-600'
              }`}
            />
            {caseStatusLabel}
          </span>
        </div>
      </div>

      {!configured && !c.demo && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
          <strong>Demo mode:</strong> Add <code className="font-mono font-semibold">GEMINI_API_KEY</code> to enable live audio transcription and structured drafting.
        </div>
      )}

      {/* Error & Retry Recovery Banner */}
      {actionError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <div className="flex items-center gap-2.5">
            <svg className="h-5 w-5 shrink-0 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="font-medium text-red-900">{actionError}</p>
              <p className="text-xs text-red-700 mt-0.5">
                {c.transcript
                  ? 'Raw transcript was saved safely. You can retry structured report drafting directly.'
                  : c.mime
                  ? 'Recording was saved safely. You can retry transcription.'
                  : 'Check connection or model configuration and retry.'}
              </p>
            </div>
          </div>
          {c.mime && !c.report && (
            <button
              type="button"
              disabled={busy || !configured}
              onClick={() => process()}
              className="min-h-[40px] rounded border border-red-300 bg-white px-4 text-xs font-semibold text-red-900 hover:bg-red-100 shadow-sm"
            >
              {c.transcript ? 'Retry structured report' : 'Retry saved recording'}
            </button>
          )}
        </div>
      )}

      {/* Mobile Tab Segmented Switcher (Visible on < 1024px) */}
      {isDraftReady && (
        <div className="flex lg:hidden rounded-lg border border-paper-border bg-paper-card p-1">
          <button
            type="button"
            onClick={() => setActiveTab('document')}
            className={`flex-1 rounded-md py-2 font-sans text-xs font-semibold transition-all ${
              activeTab === 'document'
                ? 'bg-indigo-deep text-white shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Structured Document
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('source')}
            className={`flex-1 rounded-md py-2 font-sans text-xs font-semibold transition-all ${
              activeTab === 'source'
                ? 'bg-indigo-deep text-white shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Source &amp; Dictation
          </button>
        </div>
      )}

      {/* Main Split Editorial Workspace */}
      <div
        className={`grid gap-6 items-start ${
          isDraftReady
            ? 'grid-cols-1 lg:grid-cols-[1.1fr_1.6fr]'
            : 'grid-cols-1 max-w-2xl mx-auto'
        }`}
      >
        {/* LEFT COLUMN: Source Dictation, Audio & Evidence (or Full Width during Capture) */}
        <div
          className={`space-y-6 ${
            isDraftReady && activeTab !== 'source' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Audio Capture component when no report is generated yet */}
          {!c.report && (
            <Capture
              configured={configured}
              busy={busy}
              process={process}
              notify={notify}
            />
          )}

          {/* Source Dictation & Transcript Panel */}
          <section className="rounded-xl border border-paper-border bg-paper-card p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-paper-border pb-3">
              <span className="font-mono text-xs font-semibold tracking-wider text-ink-muted uppercase">
                Source Dictation
              </span>
              {c.mime && (
                <span className="font-mono text-xs text-ink-muted">
                  Audio {c.mime.split('/')[1]?.toUpperCase() || 'WAV'}
                </span>
              )}
            </div>

            <div className="mt-4">
              <h2 className="font-serif text-xl font-normal text-ink">Original Recording</h2>
              {c.mime ? (
                <div className="mt-3">
                  <audio
                    src={'/api/' + base + '/audio?v=' + c.revision}
                    controls
                    preload="metadata"
                    className="w-full"
                  />
                </div>
              ) : (
                <p className="mt-2 text-xs italic text-ink-subtle">
                  No audio recording attached to this case.
                </p>
              )}
            </div>

            <div className="mt-5 border-t border-paper-border pt-4">
              <div className="flex items-center justify-between">
                <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Raw Transcript
                </h3>
                {activeEvidence && (
                  <button
                    type="button"
                    onClick={() => setActiveEvidence(null)}
                    className="text-xs text-indigo-deep hover:underline font-mono"
                  >
                    Clear evidence highlight
                  </button>
                )}
              </div>
              <div
                ref={transcriptRef}
                className="mt-2.5 max-h-[360px] overflow-y-auto rounded-lg border border-paper-border bg-paper p-4 text-sm leading-relaxed text-ink selection:bg-amber-200"
                style={{ borderLeftColor: '#C7C5F0', borderLeftWidth: '4px' }}
              >
                {renderHighlightedTranscript()}
              </div>
            </div>

            {/* Saved Source Recovery if Draft is Missing */}
            {c.mime && !c.report && (
              <div className="mt-5 border-t border-paper-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-ink-muted">
                    {c.transcript
                      ? 'Transcript is saved. Click below to re-run structured draft.'
                      : 'Audio is saved. Click below to re-run transcription.'}
                  </div>
                  <button
                    type="button"
                    disabled={busy || !configured}
                    onClick={() => process()}
                    className="min-h-[44px] rounded border border-indigo-deep bg-indigo-deep px-4 text-xs font-medium text-white hover:bg-indigo-hover shadow-sm"
                  >
                    {busy
                      ? 'Processing…'
                      : c.transcript
                      ? 'Generate structured report'
                      : 'Transcribe saved recording'}
                  </button>
                </div>
              </div>
            )}

            {/* Inspectable Raw API Responses */}
            {c.apiResponses &&
              Object.entries(c.apiResponses).filter(([, response]) => response !== undefined).length > 0 && (
                <div className="mt-5 border-t border-paper-border pt-4">
                  <span className="font-mono text-xs uppercase tracking-wider text-ink-muted">
                    Developer Inspection
                  </span>
                  <div className="mt-2 space-y-2">
                    {Object.entries(c.apiResponses)
                      .filter(([, response]) => response !== undefined)
                      .map(([step, response]) => (
                        <details
                          key={step}
                          className="rounded border border-paper-border bg-paper p-2.5 text-xs"
                        >
                          <summary className="cursor-pointer font-mono font-medium text-ink-muted hover:text-ink">
                            {step === 'transcription' ? 'Gemini Audio' : 'Gemini JSON'} API Response
                          </summary>
                          <pre className="mt-2 max-h-48 overflow-auto rounded bg-paper-subtle p-2 font-mono text-[11px] text-ink whitespace-pre-wrap">
                            {JSON.stringify(response, null, 2)}
                          </pre>
                        </details>
                      ))}
                  </div>
                </div>
              )}
          </section>
        </div>

        {/* RIGHT COLUMN: Typeset Casebook Document (The Visual Lead) */}
        {c.report && (
          <div
            className={`space-y-6 ${
              activeTab !== 'document' ? 'hidden lg:block' : 'block'
            }`}
          >
            <section
              className={`document-settle rounded-xl border border-paper-border bg-paper-card p-6 lg:p-8 shadow-document transition-all duration-200 ${
                flashSaved ? 'save-flash' : ''
              }`}
            >
              {/* Document Header & Review Status */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-paper-border pb-5">
                <div>
                  <span className="font-mono text-xs font-semibold tracking-wider text-indigo-deep uppercase">
                    Typeset Surgical Report
                  </span>
                  <h2 className="mt-1 font-serif text-2xl font-normal text-ink sm:text-3xl">
                    Operative Findings
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {isApproved
                      ? `Locked & approved on ${new Date(c.approved!).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}`
                      : 'Review against raw dictation before final clinical approval.'}
                  </p>
                </div>

                {/* Unified Review & Export Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  {!isApproved && (
                    confirmApprove ? (
                      <div className="flex items-center gap-2 rounded-lg border border-indigo-deep bg-indigo-tint/60 p-1.5 shadow-sm">
                        <span className="text-xs font-semibold text-indigo-deep px-1">Lock &amp; approve?</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void save(true)}
                          className="min-h-[36px] rounded border border-indigo-deep bg-indigo-deep px-3 text-xs font-semibold text-white hover:bg-indigo-hover shadow-sm"
                        >
                          {busy ? 'Processing…' : 'Yes, approve'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmApprove(false)}
                          className="min-h-[36px] rounded border border-paper-border bg-white px-3 text-xs font-medium text-ink hover:bg-paper-subtle"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => save(false)}
                          title="Save draft (Ctrl+S)"
                          className="min-h-[44px] rounded border border-paper-border bg-white px-4 text-xs font-semibold text-ink hover:bg-paper-subtle shadow-sm"
                        >
                          {busy ? 'Saving…' : 'Save draft'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmApprove(true)}
                          className="min-h-[44px] rounded border border-indigo-deep bg-indigo-deep px-4 text-xs font-semibold text-white hover:bg-indigo-hover shadow-sm"
                        >
                          Approve report
                        </button>
                      </>
                    )
                  )}

                  <button
                    type="button"
                    disabled={busy || dirty}
                    onClick={download}
                    title={dirty ? 'Save edits before downloading PDF' : 'Download signed report as PDF'}
                    className={`min-h-[44px] rounded border px-4 text-xs font-semibold shadow-sm inline-flex items-center gap-1.5 ${
                      isApproved
                        ? 'border-indigo-deep bg-indigo-deep text-white hover:bg-indigo-hover'
                        : 'border-paper-border bg-white text-ink hover:bg-paper-subtle'
                    }`}
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>

              {/* Explanatory notes on lock state */}
              {dirty && (
                <div className="mt-3 flex items-center gap-2 text-xs text-amber-800 bg-amber-50 px-3 py-1.5 rounded border border-amber-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                  <span>Unsaved edits present. Save draft or approve to enable PDF export.</span>
                </div>
              )}

              {/* Editable or Typeset Structured Fields */}
              <form
                onSubmit={e => {
                  e.preventDefault()
                  if (!isApproved) void save(false)
                }}
                className="mt-6 space-y-6"
              >
                {fieldNames.map(k => {
                  const label = fields[k]
                  const isFlagged = k === 'missingInformation' || k === 'uncertainInformation'
                  const content = edits[k]
                  const lines = content ? content.split('\n').filter(Boolean) : []

                  return (
                    <div
                      key={k}
                      className={`rounded-lg border p-4 transition-all duration-150 ${
                        isFlagged
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-paper-border bg-paper'
                      }`}
                    >
                      <div className="flex items-center justify-between pb-2">
                        <label
                          htmlFor={`field-${k}`}
                          className={`font-mono text-xs font-semibold uppercase tracking-wider ${
                            isFlagged ? 'text-amber-900' : 'text-ink-muted'
                          }`}
                        >
                          {label}
                        </label>
                        <div className="flex items-center gap-2">
                          {content && (
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(content)
                                setCopiedField(k)
                                setTimeout(() => setCopiedField(null), 1500)
                              }}
                              title="Copy field text"
                              className="font-mono text-[11px] text-ink-muted hover:text-indigo-deep transition-colors"
                            >
                              {copiedField === k ? 'Copied ✓' : 'Copy'}
                            </button>
                          )}
                          {k !== 'procedure' && lines.length > 0 && (
                            <span className="font-mono text-[10px] text-ink-subtle">
                              ({lines.length} {lines.length === 1 ? 'item' : 'items'})
                            </span>
                          )}
                          {isFlagged && (
                            <span className="font-mono text-[10px] uppercase font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                              Notice
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Read-only Typeset View for Approved Reports */}
                      {isApproved ? (
                        <div className="mt-1">
                          {k === 'procedure' ? (
                            <p className="font-serif text-xl text-ink font-medium">
                              {content || <span className="italic text-ink-subtle">None documented</span>}
                            </p>
                          ) : lines.length ? (
                            <ul className="space-y-1.5">
                              {lines.map((line, idx) => (
                                <li
                                  key={idx}
                                  className="group flex items-start justify-between gap-3 text-sm leading-relaxed text-ink"
                                >
                                  <span className="flex-1">{line}</span>
                                  <button
                                    type="button"
                                    onClick={() => jumpToEvidence(line)}
                                    title="Jump to source in raw transcript"
                                    className="shrink-0 rounded border border-paper-border bg-white px-2 py-0.5 font-mono text-[11px] text-ink-muted opacity-80 group-hover:opacity-100 hover:text-indigo-deep hover:border-indigo-deep transition-all"
                                  >
                                    Verify source ↗
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs italic text-ink-subtle">None recorded.</p>
                          )}
                        </div>
                      ) : (
                        /* Interactive Editable View for Review / Draft */
                        <div className="mt-1 space-y-2">
                          {k === 'procedure' ? (
                            <input
                              id={`field-${k}`}
                              type="text"
                              aria-label={label}
                              className="w-full min-h-[44px] rounded-md border border-paper-border bg-white px-3.5 py-2 font-sans text-sm text-ink shadow-sm focus:border-indigo-deep focus:outline-none focus:ring-1 focus:ring-indigo-deep transition-colors"
                              value={edits[k]}
                              disabled={busy}
                              onChange={e => {
                                setEdits({ ...edits, [k]: e.target.value })
                                setDirty(true)
                              }}
                            />
                          ) : (
                            <div className="space-y-2">
                              <textarea
                                id={`field-${k}`}
                                aria-label={label}
                                rows={Math.min(8, Math.max(3, (edits[k].match(/\n/g) || []).length + 1))}
                                className="w-full min-h-[88px] rounded-md border border-paper-border bg-white p-3 font-sans text-sm leading-relaxed text-ink shadow-sm focus:border-indigo-deep focus:outline-none focus:ring-1 focus:ring-indigo-deep transition-colors"
                                value={edits[k]}
                                disabled={busy}
                                onChange={e => {
                                  setEdits({ ...edits, [k]: e.target.value })
                                  setDirty(true)
                                }}
                              />
                              {lines.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  <span className="font-mono text-[11px] text-ink-subtle">
                                    Evidence links:
                                  </span>
                                  {lines.map((line, idx) => (
                                    <button
                                      key={idx}
                                      type="button"
                                      onClick={() => jumpToEvidence(line)}
                                      className="rounded bg-paper-subtle hover:bg-indigo-tint hover:text-indigo-deep border border-paper-border px-2 py-0.5 font-mono text-[11px] text-ink-muted transition-colors"
                                    >
                                      Line {idx + 1} ↗
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </form>

              {/* Footer Stamp */}
              <div className="mt-8 border-t border-paper-border pt-4 flex flex-wrap items-center justify-between text-xs text-ink-muted">
                <span>Clinote Editorial Casebook Format</span>
                <span className="font-mono">
                  {isApproved ? 'Official Clinical Document' : 'Draft · Pending Physician Sign-off'}
                </span>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
