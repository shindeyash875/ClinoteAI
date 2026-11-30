import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { LiveCapture } from "./LiveCapture";
import { CaseMemory } from "./CaseMemory";
import { FamilyAudio } from "./FamilyAudio";
import { SharedReport } from "./SharedReport";
import { useTheme, ThemeToggle } from "./theme";
import { exportNoteAsPdf, exportNoteAsImage } from "./exportNote";
import "./styles.css";

type Case = {
  id: string;
  title: string;
  createdAt: string;
  state: string;
  mode: "live" | "demo";
  currentRevision: number | null;
  captureContext: "postoperative" | "intraoperative";
};

type CasePage = { items: Case[]; nextCursor: string | null };

type Segment = {
  id: string;
  seq: number;
  text: string;
  startMs: number | null;
  endMs: number | null;
};

type Review = {
  case: Case;
  revision: number;
  status: "draft" | "approved";
  flags: { code: string; fieldKey: string; severity: "blocking" | "warning" }[];
  approvedRevisions: number[];
  draftNotice?: string;
  additionalObservations?: { segmentId: string; quote: string; startChar: number }[];
  correctionHistory: {
    id: string;
    fieldKey: string | null;
    before: string | boolean | null;
    after: string | boolean | null;
    reason: string;
    method: string;
  }[];
  recordingId: string;
  segments: Segment[];
  fields: {
    key: string;
    value: string | boolean | null;
    citations: { quote: string; segmentId: string }[];
  }[];
};

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch("/api/v1" + path, options);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error?.message ?? "CliNote AI could not complete the request.");
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

type Proposal = {
  id: string;
  method: "voice" | "keyboard";
  origin: "live" | "fixture" | "keyboard";
  rawInput: string;
  replacement: "left" | "right";
};

const familyLanguages = { "hi-IN": "Hindi", "mr-IN": "Marathi", "ta-IN": "Tamil" } as const;
type FamilyLocale = keyof typeof familyLanguages;

type Report = {
  id: string;
  version: number;
  locale: "en-IN" | FamilyLocale;
  artifactType: "operative" | "family" | "handover" | "learning";
  origin: "fixture" | "template" | "live" | "reviewer";
  status: "draft" | "released";
  sections: { key: string; label: string; value: string; sourceFieldKeys?: string[] }[];
};

const reportMeta: Record<
  Report["artifactType"],
  { name: string; tag: string; icon: string; description: string }
> = {
  operative: {
    name: "Hindi Operative Report",
    tag: "SURGEON REVIEW",
    icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
    description: "Standardized procedural record with audio citation index",
  },
  family: {
    name: "Hindi Family Explanation",
    tag: "PATIENT & FAMILY",
    icon: "M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z",
    description: "Plain-language summary with optional read-aloud in the approved language",
  },
  handover: {
    name: "Care-Team Handover",
    tag: "CLINICAL TEAM",
    icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
    description: "PACU and floor transition brief with open findings and monitoring notes",
  },
  learning: {
    name: "Intern Learning Notes",
    tag: "MEDICAL EDUCATION",
    icon: "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253",
    description: "Educational dissection notes with mandatory PHI de-identification review",
  },
};

function HindiDraftEditor({ report, saved, path }: { report: Report; saved: (next: Report) => void; path: string }) {
  const [values, setValues] = useState(() => Object.fromEntries(report.sections.map((row) => [row.key, row.value])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  return (
    <details className="mt-4 rounded-xl border border-teal-500/20 bg-slate-900/60 p-4">
      <summary className="text-xs font-bold uppercase tracking-wider text-teal-300">
        <svg className="h-4 w-4 inline mr-1 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
        Edit Hindi Drafting Wording
      </summary>
      <form
        className="mt-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          void api<Report>(`${path}/${report.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version: report.version, values }),
          })
            .then(saved)
            .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : "Could not save this draft."))
            .finally(() => setSaving(false));
        }}
      >
        {report.sections.map((row) => (
          <label lang="hi" key={row.key} className="block space-y-1">
            <span className="text-xs font-semibold text-slate-300">{row.label}</span>
            <textarea
              className="w-full text-xs"
              rows={2}
              maxLength={2500}
              required
              value={values[row.key]}
              readOnly={row.key === "laterality" || row.key === "side_specific" || row.value === "दर्ज नहीं है"}
              onChange={(event) => {
                const value = event.target.value;
                setValues((current) => ({ ...current, [row.key]: value }));
              }}
            />
          </label>
        ))}
        {error && (
          <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 p-2 rounded-lg border border-rose-800/40">
            {error}
          </p>
        )}
        <button className="btn-secondary !text-xs !py-1.5 !px-3" disabled={saving}>
          {saving ? "Saving Draft…" : "Save New Draft Version"}
        </button>
      </form>
    </details>
  );
}

function ReportPanel({
  caseId,
  revision,
  demo,
  liveAvailable,
  canGenerate,
}: {
  caseId: string;
  revision: number;
  demo: boolean;
  liveAvailable: boolean;
  canGenerate: boolean;
}) {
  const [reports, setReports] = useState<Report[]>([]);
  const [familyLocale, setFamilyLocale] = useState<FamilyLocale>("hi-IN");
  const [attested, setAttested] = useState<Record<string, boolean>>({});
  const [checkedIdentifiers, setCheckedIdentifiers] = useState<Record<string, boolean>>({});
  const [shared, setShared] = useState<{ reportId: string; url: string; expiresAt: string }>();
  const [shareStatus, setShareStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const path = `/cases/${caseId}/reports`;

  const english = reports.find((report) => report.locale === "en-IN" && report.artifactType === "operative");
  const hindi = reports.find((report) => report.locale === "hi-IN" && report.artifactType === "operative");
  const families = reports.filter((report) => report.artifactType === "family");
  const requestedFamilyLocale = demo ? "hi-IN" : familyLocale;
  const family = families.find((report) => report.locale === requestedFamilyLocale);
  const handover = reports.find((report) => report.artifactType === "handover");
  const learning = reports.find((report) => report.artifactType === "learning");

  useEffect(() => {
    let current = true;
    api<{ items: Report[] }>(`${path}?revision=${revision}`)
      .then((data) => {
        if (current) setReports(data.items);
      })
      .catch(() => {
        if (current) setError("Could not load reports. Reopen the case to try again.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path, revision]);

  async function submitReport(artifactType: Report["artifactType"], report?: Report) {
    setLoading(true);
    setError("");
    try {
      const updated = await api<Report>(report ? `${path}/${report.id}/approve` : path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify(
          report
            ? {
                revision,
                version: report.version,
                attested: true,
                ...(artifactType === "learning" ? { deidentified: checkedIdentifiers[report.id] } : {}),
              }
            : {
                revision,
                locale: artifactType === "family" ? requestedFamilyLocale : artifactType === "operative" ? "hi-IN" : "en-IN",
                artifactType,
              }
        ),
      });
      setReports((previous) => [...previous.filter((item) => item.id !== updated.id), updated]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update the report.");
    } finally {
      setLoading(false);
    }
  }

  async function share(report: Report, revoke = false) {
    setLoading(true);
    setError("");
    setShareStatus("");
    try {
      if (revoke) {
        await api(`${path}/${report.id}/share`, { method: "DELETE" });
        setShared((current) => (current?.reportId === report.id ? undefined : current));
        setShareStatus("Previous view link has been revoked.");
      } else {
        const result = await api<{ token: string; expiresAt: string }>(`${path}/${report.id}/share`, { method: "POST" });
        setShared({
          reportId: report.id,
          url: `${window.location.origin}/#report=${result.token}`,
          expiresAt: result.expiresAt,
        });
        setShareStatus("A new secure, time-limited link is ready.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update report access.");
    } finally {
      setLoading(false);
    }
  }

  function copyShareUrl() {
    if (!shared?.url) return;
    navigator.clipboard.writeText(shared.url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <section id="audience-outputs" className="mt-8 glass-panel rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-xl" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between pb-5 border-b border-teal-500/15 gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/10 text-teal-300 border border-teal-500/25">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
              </svg>
            </span>
            <h2 className="text-xl font-bold text-white tracking-tight">Audience-Tailored Clinical Outputs</h2>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Synthesize dedicated views for each stakeholder from approved source revision {revision}.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-300 border border-teal-500/20">
          <span className="h-2 w-2 rounded-full bg-teal-400"></span>
          REVISION {revision} APPROVED SOURCE
        </span>
      </div>

      {error && (
        <div role="alert" className="mt-4 text-xs text-rose-300 bg-rose-950/40 border border-rose-800/40 rounded-xl p-3 flex items-center gap-2">
          <svg className="h-4 w-4 text-rose-400 shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}

      {/* Grid of Released Reports */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        {reports
          .filter((report) => report.status === "released")
          .map((report) => {
            const meta = reportMeta[report.artifactType];
            const isEnglishOperative = report.artifactType === "operative" && report.locale === "en-IN";
            return (
              <div
                key={report.id}
                className="rounded-xl border border-teal-500/25 bg-slate-900/60 p-5 space-y-3 transition-all hover:border-teal-400/40"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-300 border border-teal-500/20">
                    {meta?.tag ?? "RELEASED"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
                    RELEASED
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-white">
                    {report.artifactType === "family" && report.locale !== "en-IN" ? `${familyLanguages[report.locale]} Family Explanation` : isEnglishOperative ? "English Operative Report" : meta?.name ?? report.artifactType}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{meta?.description}</p>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-slate-800">
                  <a
                    className="btn-primary !text-xs !py-1.5 !px-3"
                    href={`/api/v1${path}/${report.id}/export`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                    </svg>
                    Print / Save PDF
                  </a>

                  {report.artifactType !== "operative" && (
                    <div className="flex items-center gap-1.5">
                      <button
                        className="btn-secondary !text-xs !py-1.5 !px-3"
                        disabled={loading}
                        onClick={() => void share(report)}
                      >
                        <svg className="h-3.5 w-3.5 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                        </svg>
                        Create View Link
                      </button>
                      <button
                        className="btn-danger !text-xs !py-1.5 !px-2.5"
                        disabled={loading}
                        onClick={() => void share(report, true)}
                        title="Revoke active link"
                      >
                        Revoke
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
      </div>

      {/* Synthesis Trigger Buttons */}
      {canGenerate && english && (
        <div className="mt-6 pt-5 border-t border-teal-500/15">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-300 mb-3">
            Generate Additional Audience Artifacts:
          </p>
          <div className="flex flex-wrap gap-2.5">
            {!hindi && (demo || liveAvailable) && (
              <button
                className="btn-primary !text-xs !py-2"
                disabled={loading}
                onClick={() => void submitReport("operative")}
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Generate Hindi Operative Report
              </button>
            )}
            {!demo && liveAvailable && (
              <label className="flex items-center gap-2 text-xs">
                Family language
                <select value={familyLocale} disabled={loading} onChange={(event) => setFamilyLocale(event.target.value as FamilyLocale)}>
                  {Object.entries(familyLanguages).map(([locale, name]) => <option key={locale} value={locale}>{name}</option>)}
                </select>
              </label>
            )}
            {!family && (demo || liveAvailable) && (
              <button
                className="btn-secondary !text-xs !py-2"
                disabled={loading}
                onClick={() => void submitReport("family")}
              >
                <svg className="h-4 w-4 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
                Generate {familyLanguages[requestedFamilyLocale]} Family Explanation
              </button>
            )}
            {!handover && (
              <button
                className="btn-secondary !text-xs !py-2"
                disabled={loading}
                onClick={() => void submitReport("handover")}
              >
                <svg className="h-4 w-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                Generate Care-Team Handover
              </button>
            )}
            {!learning && (
              <button
                className="btn-secondary !text-xs !py-2"
                disabled={loading}
                onClick={() => void submitReport("learning")}
              >
                <svg className="h-4 w-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                Generate Intern Learning Notes
              </button>
            )}
          </div>
        </div>
      )}

      {/* Share Link Banner */}
      {shared && (
        <div className="mt-5 rounded-xl border border-teal-500/35 bg-teal-950/40 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-teal-300 uppercase tracking-wider flex items-center gap-1.5">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              Time-Limited Encrypted View Link
            </span>
            <span className="text-[11px] text-teal-400 font-mono">
              Valid until {new Date(shared.expiresAt).toLocaleTimeString()}
            </span>
          </div>

          <div className="flex gap-2">
            <input
              readOnly
              className="w-full text-xs font-mono !py-2"
              value={shared.url}
              onFocus={(event) => event.target.select()}
            />
            <button className="btn-primary !text-xs !py-2 !px-4 shrink-0" onClick={copyShareUrl}>
              {copied ? "Copied!" : "Copy Link"}
            </button>
          </div>
          {shareStatus && <p className="text-[11px] text-teal-300">{shareStatus}</p>}
        </div>
      )}

      {/* Family Audio Read-Aloud */}
      {families.filter((report) => report.status === "released").map((report) => (
        <FamilyAudio
          key={report.id}
          locale={report.locale}
          providerAvailable={liveAvailable}
          path={`/api/v1${path}/${report.id}/speech`}
          text={report.sections.map((row) => `${row.label}। ${row.value}`).join("\n")}
        />
      ))}

      {/* Draft Reviews for Release */}
      {canGenerate &&
        english &&
        [hindi, ...families, handover, learning].map(
          (draft) =>
            draft?.status === "draft" && (
              <div key={draft.id} className="mt-8 rounded-xl border border-amber-500/30 bg-slate-900/80 p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-amber-500/20">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-pulse"></span>
                    <h3 className="text-base font-bold text-white capitalize">
                      {reportMeta[draft.artifactType]?.name ?? draft.artifactType} ·{" "}
                      <span className="text-amber-300 font-normal">
                        {draft.origin === "live" ? "Live Translation Draft" : "Draft for Clinician Release"}
                      </span>
                    </h3>
                  </div>
                  <span className="text-xs text-amber-300 font-mono">Review Pending</span>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {[english, draft].map((report) => (
                    <div
                      key={report.id}
                      lang={report.locale}
                      className="rounded-xl bg-black/40 border border-teal-500/15 p-4 space-y-3"
                    >
                      <h4 className="text-xs font-bold uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-teal-400"></span>
                        {report.id === english.id
                          ? "Approved English Source"
                          : report.locale === "hi-IN"
                          ? "हिन्दी प्रारूप (Hindi Draft)"
                          : report.locale === "en-IN" ? "Draft Artifact for Release" : `${familyLanguages[report.locale]} Draft`}
                      </h4>
                      <dl className="space-y-3">
                        {report.sections.map((section) => (
                          <div key={section.key} className="space-y-0.5">
                            <dt className="text-xs font-semibold text-slate-300">{section.label}</dt>
                            <dd className="text-xs sm:text-sm text-slate-100 font-normal leading-relaxed">
                              {section.value}
                            </dd>
                            {section.sourceFieldKeys && (
                              <dd className="text-[11px] text-teal-400/80" lang="en">
                                Sources:{" "}
                                {section.sourceFieldKeys
                                  .map((key) => english.sections.find((item) => item.key === key)?.label ?? key)
                                  .join(", ")}
                              </dd>
                            )}
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>

                {draft.artifactType === "operative" && draft.locale === "hi-IN" && (
                  <HindiDraftEditor
                    report={draft}
                    path={path}
                    saved={(next) => {
                      setReports((current) => [...current.filter((item) => item.id !== draft.id), next]);
                    }}
                  />
                )}

                <div className="pt-2 space-y-2 border-t border-slate-800">
                  <label className="flex items-center text-xs font-medium text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(attested[draft.id])}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setAttested((current) => ({ ...current, [draft.id]: checked }));
                      }}
                    />
                    I reviewed this exact translated/adapted draft against the approved clinical source note.
                  </label>

                  {draft.artifactType === "learning" && (
                    <label className="flex items-center text-xs font-medium text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(checkedIdentifiers[draft.id])}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setCheckedIdentifiers((current) => ({ ...current, [draft.id]: checked }));
                        }}
                      />
                      I confirmed this educational copy is fully de-identified of patient names and identifiers.
                    </label>
                  )}

                  <button
                    className="btn-primary !text-xs !py-2.5 mt-2"
                    disabled={
                      !attested[draft.id] ||
                      loading ||
                      (draft.artifactType === "learning" && !checkedIdentifiers[draft.id])
                    }
                    onClick={() => void submitReport(draft.artifactType, draft)}
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Approve and Release {reportMeta[draft.artifactType]?.name ?? draft.artifactType}
                  </button>
                </div>
              </div>
            )
        )}
    </section>
  );
}

function CorrectionPanel({ review, update }: { review: Review; update: (review: Review) => void }) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [side, setSide] = useState<"left" | "right">("right");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState(false);
  const reasonInput = useRef<HTMLInputElement>(null);
  const [attested, setAttested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recordCorrection, setRecordCorrection] = useState(false);
  const [amendReason, setAmendReason] = useState("");
  const [fieldKey, setFieldKey] = useState("procedure");
  const [fieldValue, setFieldValue] = useState("");
  const [fieldReason, setFieldReason] = useState("");
  const path = `/cases/${review.case.id}`;
  const approved = review.status === "approved";
  const blockingFlags = review.flags.filter((flag) => flag.severity === "blocking");
  const hasBlockingFlags = blockingFlags.length > 0;
  const approvalLocked = approved || hasBlockingFlags || proposal !== null || busy;
  const hasUndocumentedFields = review.flags.some((flag) => flag.code === "UNDOCUMENTED");

  function post<T>(suffix: string, payload: object) {
    return api<T>(path + suffix, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify(payload),
    });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  }

  function propose(voice: boolean) {
    setReasonError(false);
    void run(async () => {
      const next = await post<Proposal>("/corrections", {
        revision: review.revision,
        fieldKey: "laterality",
        ...(voice ? { fixtureId: "laterality-correction-v1" } : { text: side }),
      });
      setProposal(next);
      setSide(next.replacement);
      setReason("");
    });
  }

  if (recordCorrection) {
    return (
      <LiveCapture
        correction
        close={() => setRecordCorrection(false)}
        submit={async (clip) => {
          const next = await api<Proposal>(`${path}/live-correction?revision=${review.revision}`, {
            method: "POST",
            headers: { "Content-Type": "audio/wav", "Idempotency-Key": crypto.randomUUID() },
            body: clip,
          });
          setProposal(next);
          setSide(next.replacement);
          setReason("");
          setReasonError(false);
          setRecordCorrection(false);
        }}
      />
    );
  }

  return (
    <div id="note-approval" className="mt-6 scroll-mt-6 space-y-4 border-t border-teal-500/20 pt-6">
      {error && !proposal && (
        <div role="alert" className="text-xs text-rose-300 bg-rose-950/40 p-3 rounded-xl border border-rose-800/40 flex items-center gap-2">
          <svg className="h-4 w-4 text-rose-400 shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}

      <section aria-labelledby="approval-heading" className="rounded-xl border border-teal-500/30 bg-teal-950/25 p-4 space-y-3">
        <h3 id="approval-heading" className="text-sm font-bold text-teal-200">Review, Approve &amp; Export</h3>
        <p role="status" className="text-xs text-slate-300">
          {approved ? `Approved Note · Revision ${review.revision}` : `Draft Note · Revision ${review.revision}`}
        </p>
        {!approved && hasBlockingFlags && (
          <p className="text-xs text-amber-200">
            Approval is locked until you resolve:{" "}
            {blockingFlags.map((flag) => `${flag.fieldKey.replaceAll("_", " ")} (${flag.code.toLowerCase().replaceAll("_", " ")})`).join(", ")}.
          </p>
        )}
        {!approved && !hasBlockingFlags && proposal && (
          <p className="text-xs text-amber-200">Confirm or cancel the proposed correction below to continue.</p>
        )}
        {!approved && !hasBlockingFlags && !proposal && hasUndocumentedFields && (
          <p className="text-xs text-amber-200">Review the undocumented fields. They can stay undocumented if the recording leaves them unanswered.</p>
        )}
        <label className="flex items-center text-xs font-medium text-slate-200">
          <input
            className="shrink-0 disabled:cursor-default"
            type="checkbox"
            disabled={approvalLocked}
            checked={approved || attested}
            onChange={(event) => setAttested(event.target.checked)}
          />
          <span>
            I reviewed this clinical note and verified its evidence.
            {hasUndocumentedFields && " I confirm the remaining fields should be marked as undocumented."}
          </span>
        </label>
        {!approved && (
          <button
            type="button"
            className="btn-primary !py-2 !px-4"
            disabled={approvalLocked || !attested}
            onClick={() =>
              void run(async () => {
                update(await post<Review>("/approve", {
                  revision: review.revision,
                  attested: true,
                  ...(hasUndocumentedFields ? { acknowledgeUndocumented: true } : {}),
                }));
              })
            }
          >
            Approve Operative Note
          </button>
        )}
        {!approved && <p className="text-xs text-slate-300">Approve this revision to enable PDF and PNG export.</p>}
        <div className="flex flex-wrap items-center gap-2" aria-label="Export operative note" role="group">
          <button
            type="button"
            className="btn-secondary !text-xs !py-1 !px-2.5 flex items-center gap-1.5"
            disabled={!approved}
            onClick={() => exportNoteAsPdf(review)}
            title="Print or Save Note as PDF"
          >
            <svg className="h-3.5 w-3.5 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
            </svg>
            Export PDF
          </button>
          <button
            type="button"
            className="btn-secondary !text-xs !py-1 !px-2.5 flex items-center gap-1.5"
            disabled={!approved}
            onClick={() => exportNoteAsImage(review)}
            title="Download Note as High-Resolution PNG Image"
          >
            <svg className="h-3.5 w-3.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            Export Image (PNG)
          </button>
        </div>
      </section>

      {approved ? (
        review.case.state === "approved" && review.case.currentRevision === review.revision && (
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer font-semibold text-teal-300 hover:text-teal-200">
              Amend this note (start revision draft)
            </summary>
            <form
              className="mt-3 space-y-3 pt-2 border-t border-teal-500/15"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  update(await post<Review>("/amend", { revision: review.revision, reason: amendReason }));
                  setAmendReason("");
                });
              }}
            >
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Clinical Reason for Amendment
                </label>
                <input
                  className="w-full text-xs"
                  required
                  maxLength={300}
                  placeholder="Describe correction or additional findings…"
                  value={amendReason}
                  onChange={(event) => setAmendReason(event.target.value)}
                />
              </div>
              <button className="btn-secondary !text-xs !py-1.5" disabled={busy || !amendReason.trim()}>
                Start New Draft Revision
              </button>
            </form>
          </details>
        )
      ) : (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-amber-500/20">
            <h3 className="text-sm font-bold text-amber-300 uppercase tracking-wider flex items-center gap-2">
              <svg className="h-4 w-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              {hasBlockingFlags ? "Resolve Documentation Flags" : "Make a Correction"}
            </h3>
            <span className="text-[11px] font-mono text-amber-400">{hasBlockingFlags ? "Action Required" : "Optional"}</span>
          </div>

          {proposal ? (
            <div className="space-y-3 rounded-lg bg-black/40 border border-amber-500/25 p-3.5 text-xs">
              <div className="text-slate-300">
                <span className="font-semibold text-amber-300">
                  {proposal.origin === "live"
                    ? "Live Voice Transcript"
                    : proposal.origin === "fixture"
                    ? "Sample Clip Transcript"
                    : "Entered Replacement"}
                </span>
                : “{proposal.rawInput}”
              </div>

              {proposal.method === "voice" && (
                <div className="pt-1">
                  <audio className="w-full" controls src={`/api/v1${path}/corrections/${proposal.id}/audio`} />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {review.case.mode === "demo" ? (
                <button className="btn-amber !text-xs !py-2" disabled={busy} onClick={() => propose(true)}>
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                  </svg>
                  Try Sample Voice Correction (Fictional Audio)
                </button>
              ) : (
                <button className="btn-amber !text-xs !py-2" disabled={busy} onClick={() => setRecordCorrection(true)}>
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                  </svg>
                  Record Laterality Correction
                </button>
              )}
            </div>
          )}

          {/* Side selector */}
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-300">Intended Surgical Side:</span>
            <div className="flex gap-2">
              <button
                type="button"
                className={`!text-xs !py-1 !px-3 rounded-lg border transition-all ${
                  side === "left"
                    ? "bg-amber-500/25 border-amber-400 text-white font-bold"
                    : "bg-black/30 border-slate-700 text-slate-400"
                }`}
                onClick={() => setSide("left")}
              >
                Left
              </button>
              <button
                type="button"
                className={`!text-xs !py-1 !px-3 rounded-lg border transition-all ${
                  side === "right"
                    ? "bg-amber-500/25 border-amber-400 text-white font-bold"
                    : "bg-black/30 border-slate-700 text-slate-400"
                }`}
                onClick={() => setSide("right")}
              >
                Right
              </button>
            </div>
          </div>

          {proposal ? (
            <form
              className="space-y-3 pt-2"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                const rationale = reason.trim();
                if (!rationale) {
                  setError("");
                  setReasonError(true);
                  reasonInput.current?.focus();
                  return;
                }
                void run(async () => {
                  update(await post<Review>(`/corrections/${proposal.id}/confirm`, {
                    revision: review.revision, replacement: side, reason: rationale,
                  }));
                  setProposal(null);
                  setAttested(false);
                });
              }}
            >
              <div className="text-xs text-slate-400">
                Current Draft Field: <strong className="text-slate-200 capitalize">{String(review.fields.find((f) => f.key === "laterality")?.value ?? "Unresolved")}</strong>
              </div>

              <div>
                <label htmlFor="correction-reason" className="text-xs font-semibold text-slate-300 block mb-1">
                  Reason for correction (required)
                </label>
                <input
                  id="correction-reason"
                  ref={reasonInput}
                  type="text"
                  className="w-full text-xs"
                  value={reason}
                  maxLength={300}
                  required
                  aria-invalid={reasonError}
                  aria-describedby={reasonError ? "correction-reason-hint correction-reason-error" : "correction-reason-hint"}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setReasonError(false);
                  }}
                />
                <p id="correction-reason-hint" className="mt-1 text-xs text-slate-300">Briefly record how you verified the correct surgical side.</p>
                {reasonError && (
                  <p id="correction-reason-error" role="alert" className="mt-1 text-xs text-rose-300">
                    Enter the reason for this correction before confirming it.
                  </p>
                )}
                {error && <p role="alert" className="mt-1 text-xs text-rose-300">{error}</p>}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button type="submit" className="btn-primary !text-xs !py-2" disabled={busy}>
                  Confirm Correction & Update Note
                </button>
                <button
                  type="button"
                  className="btn-secondary !text-xs !py-2"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await post(`/corrections/${proposal.id}/cancel`, {});
                      setProposal(null);
                    })
                  }
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button className="btn-secondary !text-xs !py-1.5" disabled={busy} onClick={() => propose(false)}>
              Preview Typed Correction
            </button>
          )}

          {/* Edit documentation fields accordion */}
          {!proposal && (
            <details className="mt-3 text-xs pt-2 border-t border-amber-500/15">
              <summary className="cursor-pointer font-semibold text-teal-300 hover:text-teal-200">
                Edit other documentation fields manually
              </summary>
              <form
                className="mt-3 space-y-3 pt-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const value = fieldKey === "side_specific" ? (fieldValue ? fieldValue === "yes" : null) : fieldValue.trim() || null;
                  void run(async () => {
                    update(await post<Review>("/fields", { revision: review.revision, fieldKey, value, reason: fieldReason }));
                    setFieldReason("");
                    setFieldValue("");
                    setAttested(false);
                  });
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1">Field to Modify</label>
                    <select
                      className="w-full text-xs capitalize"
                      value={fieldKey}
                      onChange={(event) => {
                        setFieldKey(event.target.value);
                        setFieldValue("");
                      }}
                    >
                      {review.fields.map((field) => (
                        <option key={field.key} value={field.key}>
                          {field.key.replaceAll("_", " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1">Replacement Value</label>
                    {fieldKey === "side_specific" || fieldKey === "laterality" ? (
                      <select
                        value={fieldValue}
                        className="w-full text-xs"
                        onChange={(event) => setFieldValue(event.target.value)}
                      >
                        <option value="">Not documented</option>
                        {(fieldKey === "side_specific" ? ["yes", "no"] : ["left", "right"]).map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="w-full text-xs"
                        placeholder="Leave empty to mark undocumented"
                        maxLength={1500}
                        value={fieldValue}
                        onChange={(event) => setFieldValue(event.target.value)}
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">Correction Rationale</label>
                  <input
                    required
                    className="w-full text-xs"
                    placeholder="Clinical justification for change…"
                    maxLength={300}
                    value={fieldReason}
                    onChange={(event) => setFieldReason(event.target.value)}
                  />
                </div>

                <button className="btn-secondary !text-xs !py-1.5" disabled={busy || !fieldReason.trim()}>
                  Confirm Field Change
                </button>
              </form>
            </details>
          )}

        </div>
      )}

      {/* Correction History */}
      {review.correctionHistory.length > 0 && (
        <div className="rounded-xl border border-teal-500/20 bg-slate-900/60 p-4 space-y-3">
          <h3 className="text-xs font-bold text-teal-300 uppercase tracking-wider flex items-center gap-1.5">
            <svg className="h-3.5 w-3.5 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Audit Trail & Correction Log ({review.correctionHistory.length})
          </h3>
          <ol className="divide-y divide-slate-800 space-y-2">
            {review.correctionHistory.map((change) => (
              <li key={change.id} className="pt-2 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white capitalize">
                    {change.fieldKey
                      ? `${change.fieldKey.replaceAll("_", " ")}: ${String(change.before ?? "Undocumented")} → ${String(change.after ?? "Undocumented")}`
                      : "Amendment Draft Opened"}
                  </span>
                  <span className="text-[11px] font-mono text-teal-400">
                    {change.method === "voice"
                      ? review.case.mode === "live"
                        ? "Live Voice"
                        : "Sample Voice"
                      : "Typed Entry"}
                  </span>
                </div>
                <p className="text-slate-400 italic">“{change.reason}”</p>
                {change.method === "voice" && (
                  <audio className="mt-1 w-full" controls preload="none" src={`/api/v1${path}/corrections/${change.id}/audio`} />
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function EvidenceReview({
  review,
  close,
  update,
  liveAvailable,
}: {
  review: Review;
  close: () => void;
  update: (review: Review) => void;
  liveAvailable: boolean;
}) {
  const { theme, toggleTheme } = useTheme();
  const audio = useRef<HTMLAudioElement>(null);
  const stopAt = useRef<number | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [error, setError] = useState("");
  const [retryingDraft, setRetryingDraft] = useState(false);
  const segments = new Map(review.segments.map((segment) => [segment.id, segment]));
  const isCurrent = review.revision === review.case.currentRevision;
  const openFlags = review.status === "draft" ? review.flags : [];
  const hasBlockingFlags = openFlags.some((flag) => flag.severity === "blocking");
  const visibleSegments = review.segments.filter((segment) =>
    segment.text.toLocaleLowerCase().includes(transcriptQuery.trim().toLocaleLowerCase())
  );

  async function openRevision(revision: number) {
    setError("");
    try {
      update(await api<Review>(`/cases/${review.case.id}/review?revision=${revision}`));
    } catch {
      setError("Could not open this revision.");
    }
  }

  async function play(segment: Segment) {
    const player = audio.current;
    if (!player) return;
    setError("");
    if (segment.startMs === null || segment.endMs === null) {
      setError("Timing unavailable for this quote. Use the full recording controls.");
      return;
    }
    try {
      player.currentTime = segment.startMs / 1000;
      stopAt.current = segment.endMs / 1000;
      setActive(segment.id);
      await player.play();
    } catch {
      setError("This clip could not play. Try the recording controls.");
      stopAt.current = null;
      setActive(null);
    }
  }

  function timestamp(ms: number | null) {
    if (ms === null) return "Timing unmapped";
    const seconds = Math.floor(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  return (
    <main className="clinical-shell">
      {/* Top Navbar */}
      <div className="flex items-center justify-between py-5 border-b border-teal-500/15 gap-4">
        <button className="btn-secondary !text-xs !py-1.5 !px-3" onClick={close}>
          ← Back to Cases
        </button>
        <div className="flex items-center gap-3">
          <ThemeToggle theme={theme} toggleTheme={toggleTheme} />
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-500/20 text-teal-300 font-bold text-xs border border-teal-500/30">
              CN
            </span>
            <span className="font-extrabold text-sm tracking-tight text-white">
              CliNote <span className="text-teal-400">AI</span>
            </span>
          </div>
        </div>
      </div>

      {/* Clinical Workspace Header */}
      <header className="mt-6 glass-panel rounded-2xl p-6 sm:p-8 relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
                {review.case.mode === "live" ? "Live Provider Audio" : "Guided Benchmark Sample"}
              </span>
              <span className="text-[11px] font-mono text-slate-400">Fictional Clinical Case</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Clinical & Surgical Note Review
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              {review.case.mode === "live" && review.case.captureContext === "intraoperative"
                ? "Intraoperative stream captured during simulated procedure"
                : "Postoperative clinical debrief"} · Revision {review.revision}
            </p>
          </div>

          {/* Telemetry Metrics */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-teal-500/20 bg-slate-900/60 px-4 py-2.5 text-center min-w-[5.5rem]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Note Status</span>
              <span className={`text-base font-bold ${review.status === "approved" ? "text-emerald-400" : "text-amber-400"}`}>
                {review.status === "approved" ? "Approved" : "Draft Review"}
              </span>
            </div>
            <div className="rounded-xl border border-teal-500/20 bg-slate-900/60 px-4 py-2.5 text-center min-w-[5.5rem]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Open Flags</span>
              <span className={`text-base font-bold ${openFlags.length > 0 ? "text-amber-400" : "text-teal-300"}`}>
                {openFlags.length}
              </span>
            </div>
            <div className="rounded-xl border border-teal-500/20 bg-slate-900/60 px-4 py-2.5 text-center min-w-[5.5rem]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Source Clips</span>
              <span className="text-base font-bold text-white font-mono">{review.segments.length}</span>
            </div>
          </div>
        </div>

        {/* Revision switcher pills */}
        <div className="mt-4 pt-4 border-t border-teal-500/15 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 font-semibold mr-1">Revisions:</span>
          {review.approvedRevisions
            .filter((rev) => rev !== review.revision && rev !== review.case.currentRevision)
            .map((rev) => (
              <button key={rev} className="btn-secondary !text-xs !py-1 !px-2.5" onClick={() => void openRevision(rev)}>
                View Approved Rev {rev}
              </button>
            ))}
          {!isCurrent && review.case.currentRevision && (
            <button className="btn-primary !text-xs !py-1 !px-2.5" onClick={() => void openRevision(review.case.currentRevision!)}>
              Return to Current Revision
            </button>
          )}
        </div>
      </header>

      {/* Processing Notice Banner */}
      {review.draftNotice && review.status === "draft" && (
        <div role="status" className="mt-4 rounded-xl border border-amber-500/35 bg-amber-950/30 p-4 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 font-semibold text-xs">
            <svg className="h-4 w-4 text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>{review.draftNotice}</span>
          </div>
          {isCurrent && review.revision === 1 && (
            <button
              className="btn-secondary !text-xs !py-1.5"
              disabled={retryingDraft}
              onClick={async () => {
                setRetryingDraft(true);
                setError("");
                try {
                  update(
                    await api<Review>(`/cases/${review.case.id}/retry-draft`, {
                      method: "POST",
                      headers: { "Idempotency-Key": crypto.randomUUID() },
                    })
                  );
                } catch (failure) {
                  setError(failure instanceof Error ? failure.message : "Processing failed. Your recording is still available.");
                } finally {
                  setRetryingDraft(false);
                }
              }}
            >
              {retryingDraft
                ? "Retrying Processing…"
                : review.segments.length
                ? "Retry Gemini Note Drafting"
                : "Retry Processing Saved Audio"}
            </button>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="mt-4 text-xs text-rose-300 bg-rose-950/40 border border-rose-800/40 rounded-xl p-3 flex items-center gap-2">
          <svg className="h-4 w-4 text-rose-400 shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}

      {/* Jump Navigation */}
      <nav className="mt-6 flex flex-wrap gap-2 text-xs font-semibold" aria-label="Case Workspace Sections">
        <a href="#note-review" className="btn-secondary !text-xs !py-1.5 !px-3">
          Note Review & Fields
        </a>
        <a href="#source-audio" className="btn-secondary !text-xs !py-1.5 !px-3">
          Audio Recording Timeline
        </a>
        <a href="#note-approval" className="btn-secondary !text-xs !py-1.5 !px-3">
          {review.status === "approved" ? "Export Approved Note" : "Review & Approve"}
        </a>
        {review.status === "approved" && (
          <>
            <a href="#audience-outputs" className="btn-secondary !text-xs !py-1.5 !px-3 !border-teal-500/40 text-teal-300">
              Audience Outputs
            </a>
            <a href="#case-memory" className="btn-secondary !text-xs !py-1.5 !px-3 !border-teal-500/40 text-teal-300">
              Ask This Case
            </a>
          </>
        )}
      </nav>

      {/* Dual Column Clinical Grid */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Note Review & Fields */}
        <div className="lg:col-span-7 space-y-6">
          <section id="note-review" className="glass-panel rounded-2xl p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between pb-3 border-b border-teal-500/15 gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <svg className="h-5 w-5 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  {review.flags.some((flag) => flag.fieldKey === "laterality")
                    ? "Laterality Discrepancy Flagged"
                    : "Clinical Evidence Review"}
                </h2>
                {hasBlockingFlags && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 animate-pulse">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
                    REVIEW REQUIRED
                  </span>
                )}
              </div>
            </div>

            {review.status === "draft" && (
              <p className="text-xs text-slate-300">
                PDF and PNG exports are available after you{" "}
                <a href="#note-approval" className="font-semibold text-teal-300 underline">
                  review and approve revision {review.revision}
                </a>.
              </p>
            )}

            {/* Flags Alert Box */}
            {openFlags.length > 0 && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 p-4 space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300 block">
                  {hasBlockingFlags ? "Documentation flags to review" : "Undocumented fields to confirm"}
                </span>
                <ul className="space-y-1 text-xs text-amber-200">
                  {openFlags.map((flag) => (
                    <li key={`${flag.code}-${flag.fieldKey}`} className="capitalize flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
                      {flag.fieldKey.replaceAll("_", " ")} — {flag.code.toLowerCase().replaceAll("_", " ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Conflict Citations quick-play chips */}
            {review.fields.find((field) => field.key === "laterality")?.citations && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Conflicting Statement Audio Excerpts:
                </span>
                <div className="flex flex-wrap gap-2">
                  {review.fields
                    .find((field) => field.key === "laterality")
                    ?.citations.map((citation) => {
                      const segment = segments.get(citation.segmentId)!;
                      return (
                        <button
                          key={`${segment.id}-${citation.quote}`}
                          className={`citation-chip ${active === segment.id ? "active" : ""}`}
                          onClick={() => void play(segment)}
                        >
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                          </svg>
                          “{citation.quote}” · {timestamp(segment.startMs)}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Laterality & Field Correction Panel */}
            <CorrectionPanel key={review.revision} review={review} update={update} />

            {/* Structured Fields */}
            <div className="pt-6 border-t border-teal-500/15 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  {review.status === "approved" ? "Approved Note Fields" : "Draft Note Fields"}
                </h3>
                <span className="text-xs text-teal-400 font-mono">
                  {review.fields.filter((f) => f.value !== null).length} / {review.fields.length} Documented
                </span>
              </div>

              {review.status === "draft" && review.fields.some((field) => field.value === null) && (
                <p className="text-xs text-slate-400 bg-slate-900/50 p-3 rounded-xl border border-slate-800">
                  {review.draftNotice
                    ? "Some fields are awaiting processing. Use the recovery message above to retry."
                    : "Missing fields have no verified quote in this draft. If present in transcript, use Edit Documentation Fields to record a clinician correction."}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {review.fields.map((field) => (
                  <div
                    key={field.key}
                    className="rounded-xl border border-teal-500/15 bg-slate-900/60 p-3.5 space-y-1.5 transition-all hover:border-teal-500/35"
                  >
                    <dt className="text-xs font-bold text-teal-300 uppercase tracking-wider">
                      {field.key.replaceAll("_", " ")}
                    </dt>
                    <dd className="text-sm font-semibold text-white">
                      {field.value === null ? (
                        <span className="text-slate-500 font-normal italic">
                          {review.status === "draft" && review.draftNotice
                            ? "Awaiting processing"
                            : "Not documented"}
                        </span>
                      ) : typeof field.value === "boolean" ? (
                        field.value ? "Yes" : "No"
                      ) : (
                        field.value
                      )}
                    </dd>

                    {/* Field citations */}
                    {field.key !== "laterality" && field.citations.length > 0 && (
                      <div className="pt-1">
                        {field.citations.map((citation) => {
                          const segment = segments.get(citation.segmentId)!;
                          return (
                            <button
                              key={`${segment.id}-${citation.quote}`}
                              className="text-left text-xs text-teal-400 hover:text-teal-300 block hover:underline"
                              onClick={() => void play(segment)}
                            >
                              ▶ “{citation.quote}” · <span className="font-mono text-[11px]">{timestamp(segment.startMs)}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Additional Observations outside standard schema */}
            {Boolean(review.additionalObservations?.length) && (
              <section className="mt-6 pt-5 border-t border-teal-500/15 space-y-3">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <svg className="h-4 w-4 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                  Additional Observations ({review.additionalObservations?.length})
                </h3>
                <p className="text-xs text-slate-400">
                  Surgeon observations captured outside standard report fields. Verified in audio below.
                </p>
                <div className="space-y-2">
                  {review.additionalObservations?.map((item) => {
                    const segment = segments.get(item.segmentId);
                    return (
                      <div key={`${item.segmentId}-${item.startChar}`} className="rounded-lg bg-black/40 border border-teal-500/15 p-2.5">
                        <button
                          className="text-left text-xs text-slate-200 hover:text-teal-300 flex items-center justify-between w-full"
                          disabled={!segment}
                          onClick={() => {
                            if (segment) void play(segment);
                          }}
                        >
                          <span className="italic">“{item.quote}”</span>
                          <span className="font-mono text-[11px] text-teal-400 ml-2 shrink-0">
                            ▶ {timestamp(segment?.startMs ?? null)}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </section>
        </div>

        {/* Right Column (5 cols): Sticky Audio Timeline */}
        <div className="lg:col-span-5">
          <section id="source-audio" className="glass-panel rounded-2xl p-6 sm:p-7 space-y-4 lg:sticky lg:top-6">
            <div className="flex items-center justify-between pb-3 border-b border-teal-500/15">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <svg className="h-4 w-4 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
                Recording Timeline
              </h2>
              <span className="text-[11px] font-mono text-teal-400">{review.segments.length} Timed Segments</span>
            </div>

            <p className="text-xs text-slate-300">
              Select any transcript segment to hear the verbatim audio clip with exact millisecond synchronization.
            </p>

            {/* Audio Player */}
            <div className="rounded-xl border border-teal-500/25 bg-black/50 p-3.5 space-y-2">
              <audio
                ref={audio}
                controls
                preload="auto"
                className="w-full"
                src={`/api/v1/cases/${review.case.id}/audio/${review.recordingId}`}
                onPause={() => {
                  stopAt.current = null;
                  setActive(null);
                }}
                onTimeUpdate={() => {
                  const player = audio.current;
                  if (player && stopAt.current !== null && player.currentTime >= stopAt.current) {
                    player.pause();
                  }
                }}
              />
            </div>

            {/* Search Filter */}
            <div className="relative">
              <input
                type="search"
                placeholder="Search transcript phrases…"
                className="w-full text-xs !py-2 !pl-8"
                maxLength={120}
                value={transcriptQuery}
                onChange={(event) => setTranscriptQuery(event.target.value)}
              />
              <svg className="h-4 w-4 text-slate-400 absolute left-2.5 top-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>

            {/* Transcript Excerpts List */}
            <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
              {visibleSegments.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 bg-black/20 rounded-xl border border-dashed border-slate-800">
                  No matching transcript excerpts found.
                </div>
              ) : (
                visibleSegments.map((segment) => {
                  const isSegmentActive = active === segment.id;
                  return (
                    <button
                      key={segment.id}
                      aria-current={isSegmentActive ? "true" : undefined}
                      className={`w-full text-left p-3 rounded-xl border transition-all text-xs flex items-start gap-3 ${
                        isSegmentActive
                          ? "bg-teal-500/20 border-teal-400 text-white ring-1 ring-teal-400/50 glow-teal-sm"
                          : "bg-slate-900/60 border-teal-500/10 text-slate-300 hover:border-teal-500/30 hover:bg-slate-900/90"
                      }`}
                      onClick={() => void play(segment)}
                    >
                      <span className="font-mono text-[11px] font-bold text-teal-400 bg-black/40 px-2 py-0.5 rounded border border-teal-500/20 shrink-0">
                        {timestamp(segment.startMs)}
                      </span>
                      <span className="leading-relaxed flex-1">{segment.text}</span>
                      {isSegmentActive && (
                        <span className="flex items-center gap-0.5 shrink-0 pt-0.5" aria-hidden="true">
                          <span className="w-1 h-3 bg-teal-400 rounded-full animate-pulse"></span>
                          <span className="w-1 h-4 bg-teal-300 rounded-full animate-pulse" style={{ animationDelay: "0.15s" }}></span>
                          <span className="w-1 h-2 bg-teal-400 rounded-full animate-pulse" style={{ animationDelay: "0.3s" }}></span>
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Audience Reports Panel */}
      {review.status === "approved" && (
        <ReportPanel
          key={review.revision}
          caseId={review.case.id}
          revision={review.revision}
          demo={review.case.mode === "demo"}
          liveAvailable={liveAvailable}
          canGenerate={isCurrent}
        />
      )}

      {/* Case Memory AI Query */}
      {review.status === "approved" && (
        <CaseMemory
          caseId={review.case.id}
          revision={review.revision}
          voiceAvailable={liveAvailable}
          play={(sequence) => {
            const segment = review.segments.find((item) => item.seq === sequence);
            if (segment) void play(segment);
          }}
        />
      )}
    </main>
  );
}

function App() {
  const { theme, toggleTheme } = useTheme();
  const [page, setPage] = useState<CasePage>({ items: [], nextCursor: null });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const pendingKey = useRef<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [liveAvailable, setLiveAvailable] = useState(false);
  const [liveLocked, setLiveLocked] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [capture, setCapture] = useState(false);
  const liveCase = useRef<Case | null>(null);
  const liveCreateKey = useRef<string | null>(null);

  useEffect(() => {
    void api<{ liveAvailable: boolean; liveAccessRequired: boolean; sessionLiveEnabled: boolean }>("/capabilities")
      .then((data) => {
        setLiveAvailable(data.sessionLiveEnabled);
        setLiveLocked(data.liveAvailable && data.liveAccessRequired && !data.sessionLiveEnabled);
      })
      .catch(() => undefined);

    api<CasePage>("/cases")
      .then(setPage)
      .catch((failure: unknown) => {
        if (!(failure instanceof ApiError && failure.status === 401)) {
          setError("Could not load saved cases.");
        }
      })
      .finally(() => setBusy(false));
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (capture) {
    return (
      <LiveCapture
        close={() => setCapture(false)}
        submit={async (clip, context) => {
          const json = { "Content-Type": "application/json" };
          await api("/session", { method: "POST", headers: json, body: JSON.stringify({ acknowledged: true }) });
          liveCreateKey.current ??= crypto.randomUUID();
          if (liveCase.current && liveCase.current.captureContext !== context) {
            liveCase.current = null;
            liveCreateKey.current = crypto.randomUUID();
          }
          if (!liveCase.current) {
            liveCase.current = await api<Case>("/cases", {
              method: "POST",
              headers: { ...json, "Idempotency-Key": liveCreateKey.current },
              body: JSON.stringify({ kind: "live", title: "Fictional live dictation", captureContext: context }),
            });
          }
          const id = liveCase.current.id;
          if ((await api<Case>(`/cases/${id}`)).state === "review") {
            setReview(await api<Review>(`/cases/${id}/review`));
          } else {
            setReview(
              await api<Review>(`/cases/${id}/live-dictation`, {
                method: "POST",
                headers: { "Content-Type": "audio/wav", "Idempotency-Key": crypto.randomUUID() },
                body: clip,
              })
            );
          }
          liveCase.current = null;
          liveCreateKey.current = null;
          setCapture(false);
          setPage(await api<CasePage>("/cases"));
        }}
      />
    );
  }

  function createCase() {
    void run(async () => {
      const json = { "Content-Type": "application/json" };
      await api("/session", { method: "POST", headers: json, body: JSON.stringify({ acknowledged: true }) });
      pendingKey.current ??= crypto.randomUUID();
      const created = await api<Case>("/cases", {
        method: "POST",
        headers: { ...json, "Idempotency-Key": pendingKey.current },
        body: JSON.stringify({ kind: "sample" }),
      });
      const loaded = await api<Review>(`/cases/${created.id}/dictation`, {
        method: "POST",
        headers: { ...json, "Idempotency-Key": pendingKey.current },
        body: JSON.stringify({ fixtureId: "laterality-v1" }),
      });
      pendingKey.current = null;
      setReview(loaded);
      setPage(await api<CasePage>("/cases"));
    });
  }

  const workspaceCases = liveAvailable ? page.items.filter((item) => item.mode === "live") : page.items;
  const sampleCases = liveAvailable ? page.items.filter((item) => item.mode === "demo") : [];

  function renderCaseList(items: Case[]) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((item) => {
          const isClickable = item.state === "review" || item.state === "approved";
          const isApproved = item.state === "approved";
          return (
            <div
              key={item.id}
              className="glass-card rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider uppercase ${
                      isApproved
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                        : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${isApproved ? "bg-emerald-400" : "bg-amber-400"}`}></span>
                    {isApproved ? "Approved Note" : "Needs Review"}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 uppercase">
                    {item.mode === "live" ? "Live Voice" : "Sample Demo"}
                  </span>
                </div>

                <div>
                  {isClickable ? (
                    <button
                      className="text-left font-bold text-white text-base hover:text-teal-300 transition-colors block"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          setReview(await api<Review>(`/cases/${item.id}/review`));
                        })
                      }
                    >
                      {item.title}
                    </button>
                  ) : (
                    <h3 className="font-bold text-white text-base">{item.title}</h3>
                  )}
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1">
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
                {isClickable ? (
                  <button
                    className="btn-primary !text-xs !py-1.5 !px-3.5"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        setReview(await api<Review>(`/cases/${item.id}/review`));
                      })
                    }
                  >
                    Open Review →
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Processing audio…</span>
                )}

                <button
                  className="btn-danger !text-xs !py-1 !px-2.5"
                  disabled={busy}
                  aria-label={`Delete case created ${new Date(item.createdAt).toLocaleString()}`}
                  onClick={() =>
                    void run(async () => {
                      await api(`/cases/${item.id}`, { method: "DELETE" });
                      setPage(await api<CasePage>("/cases"));
                    })
                  }
                >
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (review) {
    return (
      <EvidenceReview
        review={review}
        liveAvailable={liveAvailable}
        update={(next) => {
          setReview(next);
          setPage((current) => ({
            ...current,
            items: current.items.map((item) => (item.id === next.case.id ? next.case : item)),
          }));
        }}
        close={() => setReview(null)}
      />
    );
  }

  return (
    <main className="judge-shell">
      {/* Top Header Navigation */}
      <nav className="flex items-center justify-between py-6 border-b border-teal-500/15">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-700 text-slate-950 font-black text-base shadow-lg shadow-teal-500/25">
            CN
          </span>
          <div>
            <span className="text-lg font-black tracking-tight text-white flex items-center gap-1.5">
              CliNote <span className="text-teal-400">AI</span>
            </span>
            <span className="text-[10px] tracking-wider uppercase font-semibold text-slate-400 block -mt-1">
              Clinical Voice Grounding
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle theme={theme} toggleTheme={toggleTheme} />
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-300 border border-teal-500/25">
            <span className="h-2 w-2 rounded-full bg-teal-400 animate-pulse"></span>
            {liveAvailable ? "LIVE WORKSPACE ACTIVE" : "GUIDED BENCHMARK AVAILABLE"}
          </span>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="mt-8 glass-panel rounded-3xl p-8 sm:p-12 relative overflow-hidden shadow-2xl">
        {/* Ambient background lighting */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-96 h-96 rounded-full bg-teal-500/15 blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 -ml-20 -mb-20 w-80 h-80 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none"></div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-teal-500/10 text-teal-300 border border-teal-500/30">
              <span className="h-2 w-2 rounded-full bg-teal-400"></span>
              Clinical & Surgical AI · Multi-Language Grounding
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.12]">
              From Doctor's Voice to{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-300 via-emerald-300 to-teal-400">
                Evidence-Backed Clinical Notes.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
              Designed for OPD clinics and operating suites. Dictate in any language, verify laterality with auditable audio citations, and generate multilingual patient explanations with instant voice read-aloud.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {liveAvailable ? (
                <button
                  className="btn-primary !text-sm !py-3 !px-6 animate-shimmer"
                  disabled={busy}
                  onClick={() => setCapture(true)}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                  </svg>
                  Start Live Clinical Dictation
                </button>
              ) : (
                <button
                  className="btn-primary !text-sm !py-3 !px-6 animate-shimmer"
                  disabled={busy}
                  onClick={createCase}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                  </svg>
                  Try the Sample Case (Keyless Demo)
                </button>
              )}
            </div>

            <p className="text-xs text-slate-400">
              {liveAvailable
                ? "Capture high-fidelity audio from microphone or upload a mono PCM WAV file."
                : "The benchmark opens instantly into interactive evidence review. Zero setup or microphone required."}
            </p>
          </div>

          {/* Right Hero Visual Card */}
          <div className="lg:col-span-5">
            {liveAvailable ? (
              <div className="rounded-2xl border border-teal-500/25 bg-slate-900/80 p-6 space-y-4 shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-teal-500/15">
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
                    Clinical AI Pipeline
                  </span>
                  <span className="text-[11px] font-mono text-emerald-400">Deterministic</span>
                </div>
                <ol className="space-y-3">
                  <li className="flex items-start gap-3 p-2.5 rounded-xl bg-black/40 border border-teal-500/10">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs font-bold shrink-0">
                      01
                    </span>
                    <div>
                      <strong className="text-xs font-bold text-white block">Capture Observations</strong>
                      <p className="text-[11px] text-slate-400">Hands-free voice capture during or after surgery.</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3 p-2.5 rounded-xl bg-black/40 border border-teal-500/10">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs font-bold shrink-0">
                      02
                    </span>
                    <div>
                      <strong className="text-xs font-bold text-white block">Audit Evidence Clips</strong>
                      <p className="text-[11px] text-slate-400">Inspect laterality flags linked to verbatim audio quotes.</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3 p-2.5 rounded-xl bg-black/40 border border-teal-500/10">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-500/20 text-teal-300 font-mono text-xs font-bold shrink-0">
                      03
                    </span>
                    <div>
                      <strong className="text-xs font-bold text-white block">Multimodal Synthesis</strong>
                      <p className="text-[11px] text-slate-400">Release tailored reports for surgeon, team, family, & interns.</p>
                    </div>
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-2xl border border-teal-500/25 bg-slate-900/80 p-6 space-y-4 shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-teal-500/15">
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
                    Source Waveform Preview
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">Benchmark Case</span>
                </div>

                {/* Simulated acoustic frequency bars */}
                <div className="flex items-center justify-between gap-1 h-14 bg-black/40 rounded-xl px-4 py-2 border border-teal-500/15" aria-hidden="true">
                  {[12, 18, 28, 22, 40, 26, 48, 36, 20, 32, 44, 28, 16, 24, 42, 50, 34, 20, 38, 25, 14, 28, 40, 22, 14, 18, 10].map((h, i) => (
                    <span
                      key={i}
                      className="w-1.5 rounded-full transition-all duration-300"
                      style={{
                        height: `${h}px`,
                        backgroundColor: i === 4 || i === 15 ? "#f59e0b" : "#14b8a6",
                        opacity: i >= 18 ? 0.7 : 1,
                      }}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping"></span>
                  Laterality Discrepancy Flagged
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-black/30 border border-slate-800 text-slate-300">
                    <span className="font-mono text-teal-400 text-[11px]">0:03</span>
                    <span className="italic">“I initially recorded the left side.”</span>
                  </div>
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-black/30 border border-slate-800 text-slate-300">
                    <span className="font-mono text-amber-400 text-[11px]">0:06</span>
                    <span className="italic">“I later recorded the right side.”</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Hosted Unlock Drawer */}
        {liveLocked && (
          <details className="mt-6 pt-5 border-t border-teal-500/20 text-xs">
            <summary className="cursor-pointer font-bold uppercase tracking-wider text-teal-300">
              Unlock Hosted Voice Evaluation
            </summary>
            <form
              className="mt-3 flex flex-wrap items-end gap-3 pt-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  await api("/session", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ acknowledged: true, accessCode }),
                  });
                  setAccessCode("");
                  setLiveLocked(false);
                  setLiveAvailable(true);
                });
              }}
            >
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">Evaluation Password</label>
                <input
                  type="password"
                  autoComplete="off"
                  required
                  maxLength={256}
                  placeholder="Enter access code…"
                  value={accessCode}
                  onChange={(event) => setAccessCode(event.target.value)}
                />
              </div>
              <button className="btn-secondary !text-xs !py-2" disabled={busy || !accessCode}>
                Unlock Voice Evaluation
              </button>
            </form>
          </details>
        )}
      </header>

      {error && (
        <div role="alert" className="mt-4 text-xs text-rose-300 bg-rose-950/40 border border-rose-800/40 rounded-xl p-3 flex items-center gap-2">
          <svg className="h-4 w-4 text-rose-400 shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}

      {/* 4 Audience Artifacts Showcase Cards */}
      <section className="mt-10 space-y-4" aria-label="Outputs from the reviewed case">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight">One Recording. Four Targeted Outputs.</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every stakeholder receives precise, purpose-built documentation grounded in the same audio source.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <article className="glass-card rounded-2xl p-5 space-y-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/15 text-teal-300 border border-teal-500/25">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-white">Surgeon Operative Record</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Official clinical report with verifiable audio citations, timestamped quotes, and PDF export.
            </p>
          </article>

          <article className="glass-card rounded-2xl p-5 space-y-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-white">Care-Team Handover</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              PACU and floor recovery transition with active vital findings, alerts, and open follow-ups.
            </p>
          </article>

          <article className="glass-card rounded-2xl p-5 space-y-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/25">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-white">Multilingual Family Explanation</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Plain-language Hindi, Marathi, or Tamil drafts for separate review and read-aloud.
            </p>
          </article>

          <article className="glass-card rounded-2xl p-5 space-y-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/15 text-purple-300 border border-purple-500/25">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-white">Intern Learning Notes</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Surgical teaching notes with mandatory clinician de-identification verification.
            </p>
          </article>
        </div>
      </section>

      {/* Your Cases Section */}
      <section className="mt-12 space-y-4" aria-busy={busy}>
        <div className="flex items-center justify-between pb-3 border-b border-teal-500/15">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <svg className="h-5 w-5 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
            Your Clinical Cases
          </h2>
          <span className="text-xs text-teal-400 font-mono">{workspaceCases.length} Cases</span>
        </div>

        {workspaceCases.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 bg-black/20 rounded-2xl border border-dashed border-slate-800 space-y-3">
            <p>{busy ? "Loading clinical cases…" : "No active cases found."}</p>
            {!liveAvailable && (
              <button className="btn-primary !text-xs" disabled={busy} onClick={createCase}>
                Load Guided Benchmark Case
              </button>
            )}
          </div>
        ) : (
          renderCaseList(workspaceCases)
        )}

        {page.nextCursor && (
          <button
            className="btn-secondary !text-xs !py-2 mt-4"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const next = await api<CasePage>(`/cases?cursor=${page.nextCursor}`);
                setPage({ items: [...page.items, ...next.items], nextCursor: next.nextCursor });
              })
            }
          >
            Load More Cases
          </button>
        )}
      </section>

      {/* Presentation Fallback Accordion */}
      {liveAvailable && (
        <details className="mt-8 rounded-xl border border-teal-500/20 bg-slate-900/40 p-4 text-xs">
          <summary className="cursor-pointer font-bold uppercase tracking-wider text-teal-300">
            Presentation Fallback & Benchmark Sample
          </summary>
          <div className="mt-3 space-y-3 pt-2 border-t border-teal-500/15">
            <p className="text-slate-300">
              Launch a prerecorded fictional case to demonstrate the complete evidence review and Hindi generation without live audio input.
            </p>
            <button className="btn-secondary !text-xs" disabled={busy} onClick={createCase}>
              Open Guided Benchmark Case
            </button>
            {sampleCases.length > 0 && <div className="mt-3">{renderCaseList(sampleCases)}</div>}
          </div>
        </details>
      )}
    </main>
  );
}

const sharedToken = /^#report=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1];
createRoot(document.getElementById("root")!).render(sharedToken ? <SharedReport token={sharedToken} /> : <App />);
