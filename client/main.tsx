import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { CaseSummary, CaseDetail } from '../shared/clinical.ts'
import { api, json, message } from './api.ts'
import { CaseView } from './CaseView.tsx'
import './style.css'

function status(c: CaseSummary) {
  return c.approved ? 'Approved' : c.hasDraft ? 'In review' : 'Recording'
}

const route = () => location.hash.match(/^#case\/([a-f0-9]+)$/)?.[1] || ''

function App() {
  const [id, setId] = useState(route)
  const [list, setList] = useState<CaseSummary[]>([])
  const [current, setCurrent] = useState<CaseDetail | null>(null)
  const [configured, setConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('All cases')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const [samples, setSamples] = useState<{ id: string; title: string }[]>([])
  const [sampleId, setSampleId] = useState('')

  useEffect(() => {
    const navigate = () => setId(route())
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    async function load() {
      const config = await api<{ configured: boolean; samples: { id: string; title: string }[] }>('config')
      if (id) {
        const value = await api<CaseDetail>('cases/' + id)
        if (active) setCurrent(value)
      } else {
        const value = await api<CaseSummary[]>('cases')
        if (active) setList(value)
      }
      if (active) {
        setConfigured(config.configured)
        setSamples(config.samples)
        if (!sampleId && config.samples.length > 0) {
          setSampleId(config.samples[0].id)
        }
      }
    }
    load()
      .catch(e => {
        if (active) setError(message(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    if (notice) {
      const handle = setTimeout(() => setNotice(''), 6000)
      return () => clearTimeout(handle)
    }
  }, [notice])

  async function create(demo: boolean, specificSampleId?: string) {
    setBusy(true)
    try {
      const chosenSample = specificSampleId || sampleId || samples[0]?.id
      const payload = demo
        ? { demo: true, sampleId: chosenSample }
        : { title: title.trim() || `Teaching Case ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` }
      const c = await api<CaseDetail>('cases', json('POST', payload))
      dialog.current?.close()
      setTitle('')
      location.hash = 'case/' + c.id
    } catch (e) {
      setNotice(message(e))
    } finally {
      setBusy(false)
    }
  }

  const shown = list.filter(c => filter === 'All cases' || status(c) === filter)
  const activeSample = samples.find(s => s.id === (sampleId || samples[0]?.id)) || samples[0]

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col font-sans selection:bg-[#E9E4D6]">
      {/* Editorial Header */}
      <header className="border-b border-paper-border bg-paper sticky top-0 z-20">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <a href="#" className="flex items-center gap-2.5 font-serif text-2xl font-normal tracking-tight text-ink hover:opacity-90 transition-opacity">
              <img alt="Clinote logo" src="/mark.svg" className="w-6 h-6 shrink-0" />
              <span>Clinote</span>
            </a>
            <span className="hidden sm:inline-block h-4 w-px bg-paper-rule" />
            <span className="hidden sm:inline-block text-xs text-ink-muted font-medium">
              Surgical Casebook Workspace
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-xs font-mono text-ink-muted">
              <span className={`h-2 w-2 rounded-full ${configured ? 'bg-[#2E8B62]' : 'bg-amber-600'}`} />
              <span className="hidden md:inline">{configured ? 'Gemini 3.5 Flash Active' : 'Local Offline Mode'}</span>
            </div>

            <button
              type="button"
              onClick={() => dialog.current?.showModal()}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-md border border-indigo-deep bg-indigo-deep text-white hover:bg-indigo-hover shadow-sm transition-all"
            >
              ＋ New case
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {loading ? (
          <div className="py-24 text-center">
            <div className="inline-flex items-center gap-2.5 text-sm font-mono text-ink-muted">
              <svg className="h-4 w-4 animate-spin text-indigo-deep" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <span>Opening Clinote workspace…</span>
            </div>
          </div>
        ) : error ? (
          <div className="py-16 text-center max-w-md mx-auto">
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <p className="font-medium">{error}</p>
              <div className="mt-3">
                <a href="#" className="font-semibold underline hover:text-red-950">
                  Return to Case Overview
                </a>
              </div>
            </div>
          </div>
        ) : id && current && current.id === id ? (
          <CaseView
            key={id}
            value={current}
            configured={configured}
            notify={setNotice}
            update={c => {
              if (route() === c.id) setCurrent(c)
            }}
          />
        ) : (
          /* Presentation First Screen: Asymmetric Editorial Composition */
          <div className="space-y-12">
            {/* Top Eyebrow & Date */}
            <div className="flex items-center justify-between border-b border-paper-border pb-3">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Editorial Clinical Workspace
              </span>
              <span className="font-mono text-xs text-ink-muted">
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </div>

            {/* Asymmetric Hero Section */}
            <section className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-8 lg:gap-12 items-stretch">
              {/* LEFT COLUMN: Headline, Explanation, and Primary Action */}
              <div className="flex flex-col justify-between py-2">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-paper-border bg-paper-card px-3 py-1 text-xs font-mono text-ink-muted mb-4">
                    <span className="h-1.5 w-1.5 rounded-full bg-record-red" />
                    <span>Gemini Audio &amp; Structured Synthesis</span>
                  </div>

                  <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.25rem] font-normal tracking-tight text-ink leading-[1.12]">
                    Surgical dictations, typeset into case notes.
                  </h1>

                  <p className="mt-4 text-base sm:text-lg text-ink-muted leading-relaxed max-w-[54ch]">
                    Capture operative dictation with authentic microphone recording, generate structured clinical findings with Gemini, and review evidence-linked reports in an editorial workspace.
                  </p>
                </div>

                <div className="mt-8 pt-6 border-t border-paper-border space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => dialog.current?.showModal()}
                      className="min-h-[46px] px-6 text-sm font-semibold rounded-lg border border-indigo-deep bg-indigo-deep text-white hover:bg-indigo-hover shadow-sm transition-all inline-flex items-center gap-2.5"
                    >
                      <span className="h-2 w-2 rounded-full bg-record-red" />
                      <span>Start recording</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy || !samples.length}
                      onClick={() => create(true, 'skin-lesion')}
                      className="min-h-[46px] px-5 text-sm font-medium rounded-lg border border-paper-border bg-white text-ink hover:bg-paper-subtle transition-all inline-flex items-center gap-2 shadow-sm"
                    >
                      <span>Open demo casebook</span>
                      <span className="font-mono text-xs text-ink-muted">1-click →</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-ink-muted pt-2">
                    <span>• 32 kbps compressed audio</span>
                    <span>• JSON schema verification</span>
                    <span>• Grounded evidence links</span>
                    <span>• PDF export</span>
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Working Casebook Preview using actual app state */}
              <div className="rounded-xl border border-paper-border bg-paper-card p-6 sm:p-7 shadow-document flex flex-col justify-between relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-tint/30 rounded-full blur-2xl pointer-events-none" />

                <div>
                  <div className="flex items-center justify-between border-b border-paper-border pb-3">
                    <span className="font-mono text-xs font-semibold tracking-wider text-indigo-deep uppercase">
                      Live Sample Preview
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-[#DEF1E5] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1E5D42]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#2E8B62]" />
                      Ready to present
                    </span>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-serif text-2xl font-normal text-ink">
                        Skin lesion excision
                      </h2>
                      <span className="font-mono text-xs text-ink-muted">29s dictation</span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Teaching case with bundled dictation audio, raw transcript, and structured findings.
                    </p>
                  </div>

                  {/* Audio Preview Dock */}
                  <div className="mt-4 rounded-lg border border-paper-border bg-paper p-3">
                    <div className="flex items-center justify-between text-xs font-mono text-ink-muted mb-2">
                      <span>Dictation Audio</span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#2E8B62]" />
                        29s · bundled
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      <svg className="h-4 w-4 text-indigo-deep shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                      </svg>
                      <span className="italic text-ink-subtle">
                        "Fictional teaching case. Procedure: skin lesion excision. The specimen was sent for histology…"
                      </span>
                    </div>
                  </div>

                  {/* Typeset Findings Excerpt */}
                  <div className="mt-4 space-y-2.5">
                    <div className="rounded border border-paper-border bg-paper p-2.5 text-xs">
                      <span className="font-mono text-[10px] uppercase font-semibold text-ink-muted block">
                        Extracted Procedure
                      </span>
                      <span className="font-serif text-base text-ink font-medium mt-0.5 block">
                        skin lesion excision
                      </span>
                    </div>

                    <div className="rounded border border-paper-border bg-paper p-2.5 text-xs">
                      <span className="font-mono text-[10px] uppercase font-semibold text-ink-muted block">
                        Verified Clinical Observation
                      </span>
                      <span className="text-ink mt-0.5 block">
                        “The specimen was sent for histology.”
                      </span>
                    </div>
                  </div>
                </div>

                {/* 1-Click Launch Button for the Presenter */}
                <div className="mt-6 pt-4 border-t border-paper-border">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <label htmlFor="sample-selector" className="sr-only">
                        Select sample case
                      </label>
                      <select
                        id="sample-selector"
                        value={sampleId || samples[0]?.id || ''}
                        onChange={e => setSampleId(e.target.value)}
                        className="min-h-[40px] rounded border border-paper-border bg-white px-2.5 py-1 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-indigo-deep"
                      >
                        {samples.map(sample => (
                          <option key={sample.id} value={sample.id}>
                            {sample.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={busy || !samples.length}
                      onClick={() => create(true, sampleId || activeSample?.id)}
                      className="min-h-[42px] px-4 text-xs font-semibold rounded border border-indigo-deep bg-indigo-deep text-white hover:bg-indigo-hover shadow-sm transition-all inline-flex items-center justify-center gap-1.5"
                    >
                      <span>Open {activeSample?.title || 'Case'}</span>
                      <span className="font-mono">→</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Past Recordings & Casebook Archive (Compact List Below) */}
            <section className="rounded-xl border border-paper-border bg-paper-card p-6 lg:p-8 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-paper-border pb-4">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">
                    Case Registry
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Past surgical dictations, verified drafts, and approved records.
                  </p>
                </div>

                {/* Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-paper-border bg-paper p-1">
                  {['All cases', 'Recording', 'In review', 'Approved'].map(statusName => {
                    const count =
                      statusName === 'All cases'
                        ? list.length
                        : list.filter(c => status(c) === statusName).length
                    return (
                      <button
                        key={statusName}
                        type="button"
                        onClick={() => setFilter(statusName)}
                        className={`px-3 py-1 text-xs rounded font-medium transition-all ${
                          filter === statusName
                            ? 'bg-indigo-deep text-white shadow-sm'
                            : 'text-ink-muted hover:text-ink hover:bg-paper-subtle'
                        }`}
                      >
                        <span>{statusName}</span>
                        <span className="ml-1.5 font-mono text-[10px] opacity-75">
                          {count}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Compact Cases Table / List */}
              <div className="divide-y divide-paper-border mt-2">
                {shown.length ? (
                  shown.map(c => {
                    const isAppr = Boolean(c.approved)
                    const st = status(c)
                    return (
                      <a
                        key={c.id}
                        href={'#case/' + c.id}
                        className="group flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5 px-2 -mx-2 rounded-lg hover:bg-paper-subtle transition-all"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-serif text-lg text-ink font-medium group-hover:text-indigo-deep transition-colors truncate">
                              {c.title}
                            </span>
                            {c.demo && (
                              <span className="font-mono text-[10px] uppercase font-semibold text-ink-muted bg-paper px-1.5 py-0.5 rounded border border-paper-border">
                                Sample
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-ink-muted font-mono mt-0.5">
                            <span>ID: {c.id.slice(0, 8)}</span>
                            <span>•</span>
                            <span>{new Date(c.created).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-xs font-medium ${
                              isAppr
                                ? 'bg-[#DEF1E5] text-[#1E5D42]'
                                : c.hasDraft
                                ? 'bg-indigo-tint text-indigo-deep'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isAppr ? 'bg-[#2E8B62]' : c.hasDraft ? 'bg-indigo-deep' : 'bg-amber-600'
                              }`}
                            />
                            {st}
                          </span>
                          <span className="text-ink-muted group-hover:text-indigo-deep group-hover:translate-x-0.5 transition-all font-mono text-xs">
                            Open →
                          </span>
                        </div>
                      </a>
                    )
                  })
                ) : (
                  <div className="py-12 text-center text-ink-muted">
                    <p className="font-medium text-sm">
                      {list.length ? 'No cases in this status category.' : 'No cases in registry yet.'}
                    </p>
                    <p className="text-xs text-ink-subtle mt-1">
                      {list.length
                        ? 'Select another filter above or create a new case.'
                        : 'Record a new surgical dictation or open a teaching sample to begin.'}
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* New Case Creation Modal */}
      <dialog
        ref={dialog}
        className="rounded-xl border border-paper-border bg-paper-card p-6 sm:p-7 shadow-document max-w-md w-full backdrop:bg-ink/30"
      >
        <form
          className="space-y-4"
          onSubmit={e => {
            e.preventDefault()
            void create(false)
          }}
        >
          <div className="border-b border-paper-border pb-3">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
              New Dictation
            </span>
            <h2 className="font-serif text-2xl font-normal text-ink mt-1">
              Create Surgical Case
            </h2>
          </div>

          <div>
            <label htmlFor="case-title-input" className="block font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
              Case Title / Identifier
            </label>
            <input
              id="case-title-input"
              required
              maxLength={100}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Teaching Case 04 — Laparoscopic Appendectomy"
              className="w-full min-h-[44px] rounded-md border border-paper-border bg-white px-3.5 py-2 text-sm text-ink focus:border-indigo-deep focus:outline-none focus:ring-1 focus:ring-indigo-deep transition-colors"
            />
            <p className="mt-1.5 text-xs text-ink-muted">
              Use fictional or de-identified teaching identifiers only.
            </p>
          </div>

          <div className="pt-3 border-t border-paper-border flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="min-h-[44px] px-4 text-xs font-medium rounded border border-paper-border bg-white text-ink hover:bg-paper-subtle transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 text-xs font-semibold rounded border border-indigo-deep bg-indigo-deep text-white hover:bg-indigo-hover shadow-sm transition-all"
            >
              {busy ? 'Creating…' : 'Create & start recording'}
            </button>
          </div>
        </form>
      </dialog>

      {/* Global High-Contrast Editorial Toast Notification */}
      {notice && (
        <aside
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-ink text-white px-4 py-2.5 text-xs font-medium shadow-elevation border border-ink-muted/30 flex items-center gap-2 max-w-sm"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#56D48F]" />
          <span>{notice}</span>
        </aside>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
