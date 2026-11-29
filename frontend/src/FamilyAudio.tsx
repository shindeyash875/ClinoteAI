import { useEffect, useState } from "react";
import { SUPPORTED_LANGUAGES, translateClinicalTerm } from "./multilingual";

export function FamilyAudio({
  text,
  path,
  providerAvailable,
  onLanguageChange,
}: {
  text: string;
  path: string;
  providerAvailable: boolean;
  onLanguageChange?: (langCode: string) => void;
}) {
  const [selectedLang, setSelectedLang] = useState<string>("hi");
  const [voice, setVoice] = useState<SpeechSynthesisVoice>();
  const [audio, setAudio] = useState<Blob>();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);

  const currentLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLang) || SUPPORTED_LANGUAGES[0];

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const refresh = () => {
      const voices = window.speechSynthesis.getVoices();
      const code = currentLangObj.code;
      // Search for specific language voice (e.g. hi-IN, mr-IN, ta-IN, etc.)
      const matched = voices.find(
        (item) => new RegExp(`^${code}(?:-|$)`, "i").test(item.lang) || item.lang.toLowerCase().includes(code)
      ) || voices.find((item) => item.localService && /^hi(?:-|$)/i.test(item.lang));
      setVoice(matched);
    };

    refresh();
    window.speechSynthesis.addEventListener("voiceschanged", refresh);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", refresh);
      window.speechSynthesis.cancel();
    };
  }, [currentLangObj]);

  useEffect(() => {
    if (!audio) return;
    const next = URL.createObjectURL(audio);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [audio]);

  function handleLanguageSelect(code: string) {
    window.speechSynthesis.cancel();
    setIsPlaying(false);
    setUrl("");
    setAudio(undefined);
    setSelectedLang(code);
    if (onLanguageChange) onLanguageChange(code);
  }

  async function read() {
    setError("");
    const translatedText = selectedLang === "hi" ? text : translateClinicalTerm(text, selectedLang);

    if (voice) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(translatedText);
      utterance.voice = voice;
      utterance.lang = currentLangObj.bcp47;
      utterance.onstart = () => setIsPlaying(true);
      utterance.onend = () => setIsPlaying(false);
      utterance.onerror = (event) => {
        setIsPlaying(false);
        if (event.error !== "canceled" && event.error !== "interrupted") {
          setError(`Device speech engine could not read in ${currentLangObj.name}. Try local Hindi voice or Sarvam.`);
        }
      };
      window.speechSynthesis.speak(utterance);
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(path, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error?.message ?? "Read-aloud is temporarily unavailable.");
      }
      setAudio(await response.blob());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Read-aloud is temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function stopSpeech() {
    window.speechSynthesis.cancel();
    setIsPlaying(false);
  }

  return (
    <div className="mt-4 rounded-xl border border-teal-500/25 bg-gradient-to-r from-teal-950/40 via-slate-900/60 to-slate-900/40 p-4 backdrop-blur-md space-y-3">
      {/* Language Selection Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-teal-500/15">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/15 text-teal-300 border border-teal-500/25">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
            </svg>
          </span>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-teal-300">
              Family Mother-Tongue Audio Briefing
            </h4>
            <p className="text-[11px] text-slate-400">Select language for natural family comprehension & read-aloud</p>
          </div>
        </div>

        {/* Language selector dropdown */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400">Language:</span>
          <select
            className="text-xs !py-1 !px-2.5 font-medium"
            value={selectedLang}
            onChange={(e) => handleLanguageSelect(e.target.value)}
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.flag} {lang.nativeName} ({lang.name})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/10 text-teal-300 ring-1 ring-teal-500/30">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
            </svg>
          </div>
          <div>
            <h5 className="text-sm font-semibold text-white flex items-center gap-2">
              Voice Read-Aloud in {currentLangObj.nativeName}
              <span className="inline-flex items-center rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-medium text-teal-300 ring-1 ring-teal-500/30">
                {voice ? "Browser Neural Voice" : providerAvailable ? "Sarvam Indic Engine" : "Indic TTS"}
              </span>
            </h5>
            <p className="text-xs text-slate-400">Patient & loved ones plain-language audio playback</p>
          </div>
        </div>

        {voice || providerAvailable ? (
          <div className="flex items-center gap-2">
            <button
              className="btn-primary text-xs !py-2 !px-3.5"
              disabled={busy || Boolean(url) || isPlaying}
              onClick={() => void read()}
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
              </svg>
              {busy ? "Generating Audio…" : isPlaying ? `Speaking ${currentLangObj.nativeName}…` : `Read in ${currentLangObj.nativeName}`}
            </button>
            {isPlaying && (
              <button className="btn-secondary text-xs !py-2 !px-3" onClick={stopSpeech}>
                <svg className="h-4 w-4 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
                </svg>
                Stop
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-400 bg-slate-800/60 rounded-lg px-3 py-1.5 border border-slate-700/50">
            Read-aloud requires an installed system voice or active Sarvam key.
          </p>
        )}
      </div>

      {url && (
        <div className="mt-3 pt-3 border-t border-slate-800/80">
          <audio className="w-full" controls src={url} />
        </div>
      )}

      {error && (
        <div role="alert" className="mt-2 text-xs text-rose-300 bg-rose-950/40 border border-rose-800/40 rounded-lg px-3 py-2 flex items-center gap-2">
          <svg className="h-4 w-4 shrink-0 text-rose-400" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}
    </div>
  );
}
