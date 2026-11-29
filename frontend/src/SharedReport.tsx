import { useEffect, useState } from "react";
import { useTheme, ThemeToggle } from "./theme";
import { SUPPORTED_LANGUAGES, translateClinicalTerm, translateLabel } from "./multilingual";

type PublicReport = { locale: string; artifactType: string; sections: { label: string; value: string }[] };

const audienceNames: Record<string, { title: string; subtitle: string; icon: string }> = {
  family: {
    title: "परिवार के लिए सरल जानकारी (Family Summary)",
    subtitle: "Plain language surgical briefing prepared for the patient and loved ones",
    icon: "M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
  },
  handover: {
    title: "Postoperative Care-Team Handover",
    subtitle: "Clinical status, key operative findings, and immediate monitoring orders",
    icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
  },
  learning: {
    title: "De-identified Surgical Educational Case",
    subtitle: "Sanitized clinical notes for resident and intern teaching modules",
    icon: "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
  },
};

export function SharedReport({ token }: { token: string }) {
  const [report, setReport] = useState<PublicReport>();
  const [failed, setFailed] = useState(false);
  const [targetLang, setTargetLang] = useState<string>("hi");
  const [isPlaying, setIsPlaying] = useState(false);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/shared-report", {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error();
      setReport(await response.json());
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [token]);

  const audience = report ? audienceNames[report.artifactType] ?? {
    title: report.artifactType,
    subtitle: "Clinical document",
    icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
  } : null;

  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === targetLang) || SUPPORTED_LANGUAGES[0];

  function readAloud() {
    if (!report || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }

    const fullText = report.sections
      .map((row) => `${translateLabel(row.label, targetLang)}. ${translateClinicalTerm(row.value, targetLang)}`)
      .join("\n");

    const utterance = new SpeechSynthesisUtterance(fullText);
    utterance.lang = currentLang.bcp47;
    const voices = window.speechSynthesis.getVoices();
    const matchedVoice = voices.find((v) => new RegExp(`^${currentLang.code}`, "i").test(v.lang));
    if (matchedVoice) utterance.voice = matchedVoice;

    utterance.onstart = () => setIsPlaying(true);
    utterance.onend = () => setIsPlaying(false);
    utterance.onerror = () => setIsPlaying(false);

    window.speechSynthesis.speak(utterance);
  }

  return (
    <main className="min-h-screen py-10 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
      <div className="w-full max-w-3xl glass-panel rounded-2xl p-6 sm:p-10 shadow-2xl relative overflow-hidden">
        {/* Top glow accent */}
        <div className="absolute top-0 left-1/4 right-1/4 h-[2px] bg-gradient-to-r from-transparent via-teal-400 to-transparent"></div>

        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between pb-6 border-b border-teal-500/20 gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/20 text-teal-400 font-bold text-sm tracking-tight border border-teal-500/30">
              CN
            </span>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                CliNote <span className="text-teal-400">AI</span>
                <span className="text-[10px] tracking-wider uppercase font-semibold text-teal-300/80 bg-teal-950/60 border border-teal-500/30 px-2 py-0.5 rounded-full">
                  Verified Report
                </span>
              </h2>
              <p className="text-xs text-slate-400">Grounded Medical Documentation · Fictional Demonstration</p>
            </div>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            {/* Multilingual language switcher */}
            <div className="flex items-center gap-1.5 bg-slate-900/50 border border-teal-500/20 rounded-xl px-2.5 py-1">
              <span className="text-[11px] font-semibold text-teal-300">Language:</span>
              <select
                className="text-xs !py-0.5 !px-1.5 border-none bg-transparent font-medium"
                value={targetLang}
                onChange={(e) => {
                  window.speechSynthesis.cancel();
                  setIsPlaying(false);
                  setTargetLang(e.target.value);
                }}
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.flag} {l.nativeName}
                  </option>
                ))}
              </select>
            </div>

            <ThemeToggle theme={theme} toggleTheme={toggleTheme} />

            <button
              onClick={() => window.print()}
              className="btn-secondary !text-xs !py-1.5 !px-3"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              Print / Save
            </button>
          </div>
        </div>

        {failed ? (
          <div className="py-16 text-center space-y-3">
            <div className="mx-auto h-12 w-12 rounded-full bg-rose-950/50 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-white">This report link is unavailable</h1>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              This secure view token may have expired, was revoked by the clinician, or does not exist.
            </p>
          </div>
        ) : report && audience ? (
          <section lang={currentLang.code} className="mt-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-teal-400 text-xs font-semibold uppercase tracking-wider">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={audience.icon} />
                  </svg>
                  {currentLang.nativeName} Briefing · {currentLang.name}
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {audience.title}
                </h1>
                <p className="text-sm text-slate-400">{audience.subtitle}</p>
              </div>

              {/* Native Voice Read-Aloud Button */}
              <button
                type="button"
                className={`btn-primary !text-xs !py-2 !px-3.5 print:hidden ${isPlaying ? "!bg-rose-600" : ""}`}
                onClick={readAloud}
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
                {isPlaying ? `Stop ${currentLang.nativeName} Speech` : `Read in ${currentLang.nativeName}`}
              </button>
            </div>

            <div className="divide-y divide-teal-500/15 border-y border-teal-500/15 py-2">
              {report.sections.map((row) => (
                <div key={row.label} className="py-4 space-y-1.5">
                  <dt className="text-xs font-bold uppercase tracking-wider text-teal-400">
                    {translateLabel(row.label, targetLang)}
                  </dt>
                  <dd className="text-sm sm:text-base text-slate-200 leading-relaxed font-normal whitespace-pre-line">
                    {translateClinicalTerm(row.value, targetLang)}
                  </dd>
                </div>
              ))}
            </div>

            <div className="pt-4 flex items-center justify-between text-xs text-slate-500 border-t border-slate-800">
              <span>Security hash: {token.slice(0, 12)}…</span>
              <span>Encrypted view token · CliNote AI</span>
            </div>
          </section>
        ) : (
          <div className="py-20 text-center space-y-4" role="status">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-teal-400 border-t-transparent"></div>
            <p className="text-sm text-slate-400">Decryption and verification of report in progress…</p>
          </div>
        )}
      </div>
    </main>
  );
}
