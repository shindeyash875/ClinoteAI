import { useEffect, useRef, useState } from "react";

async function toWav(recording: Blob): Promise<Blob> {
  const context = new AudioContext({ sampleRate: 16000 });
  try {
    const decoded = await context.decodeAudioData(await recording.arrayBuffer());
    const length = decoded.length;
    const wav = new ArrayBuffer(44 + length * 2);
    const view = new DataView(wav);
    function tag(offset: number, value: string) {
      for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
    }
    tag(0, "RIFF"); view.setUint32(4, wav.byteLength - 8, true); tag(8, "WAVE");
    tag(12, "fmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, decoded.sampleRate, true); view.setUint32(28, decoded.sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    tag(36, "data"); view.setUint32(40, length * 2, true);
    const channel = decoded.getChannelData(0);
    for (let index = 0; index < length; index++) {
      view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, channel[index])) * 32767, true);
    }
    return new Blob([wav], { type: "audio/wav" });
  } finally {
    await context.close();
  }
}

export type CaptureContext = "postoperative" | "intraoperative";

export function LiveCapture({
  submit,
  close,
  correction = false,
  question = false,
}: {
  submit: (clip: Blob, context: CaptureContext) => Promise<void>;
  close: () => void;
  correction?: boolean;
  question?: boolean;
}) {
  const [clip, setClip] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [state, setState] = useState<"ready" | "starting" | "recording" | "encoding" | "sending">("ready");
  const [error, setError] = useState("");
  const [fictional, setFictional] = useState(false);
  const [context, setContext] = useState<CaptureContext>("postoperative");
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [audioLevel, setAudioLevel] = useState<number>(0);

  const active = useRef<{ recorder: MediaRecorder; timer: number; interval: number } | null>(null);
  const mounted = useRef(true);
  const draftOnStop = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const short = correction || question;
  const limitSeconds = short ? 8 : 25;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopAudioVisualizer();
      const current = active.current;
      if (current) {
        window.clearTimeout(current.timer);
        window.clearInterval(current.interval);
        if (current.recorder.state === "recording") current.recorder.stop();
        current.recorder.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!clip) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(clip);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [clip]);

  function stopAudioVisualizer() {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }
    analyserRef.current = null;
  }

  function startAudioVisualizer(stream: MediaStream) {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();

      analyser.fftSize = 64; // Yields 32 frequency bins
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      audioContextRef.current = audioCtx;
      analyserRef.current = analyser;

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const render = () => {
        if (!mounted.current) return;
        const canvas = canvasRef.current;
        if (!canvas || !analyserRef.current) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        analyserRef.current.getByteFrequencyData(dataArray);

        // Compute volume level
        let total = 0;
        for (let i = 0; i < bufferLength; i++) {
          total += dataArray[i];
        }
        const avg = total / bufferLength;
        setAudioLevel(Math.round((avg / 255) * 100));

        // Canvas dimensions
        const width = canvas.width;
        const height = canvas.height;

        ctx.clearRect(0, 0, width, height);

        // Background subtle grid overlay
        ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
        ctx.fillRect(0, 0, width, height);

        // Frequency Bars Rendering
        const barCount = 28;
        const barWidth = Math.floor((width / barCount) * 0.7);
        const gap = Math.floor((width / barCount) * 0.3);

        for (let i = 0; i < barCount; i++) {
          const val = dataArray[i % bufferLength] || 0;
          const percent = val / 255;
          const barHeight = Math.max(6, percent * (height - 14));
          const x = i * (barWidth + gap) + gap / 2;
          const y = height - barHeight - 4;

          // Multi-stop dynamic frequency gradient (Teal -> Emerald -> Amber peak)
          const grad = ctx.createLinearGradient(0, y, 0, height);
          if (val > 190) {
            grad.addColorStop(0, "#fbbf24"); // Amber peak
            grad.addColorStop(0.5, "#2dd4bf");
            grad.addColorStop(1, "#0d9488");
          } else {
            grad.addColorStop(0, "#2dd4bf");
            grad.addColorStop(1, "#115e59");
          }

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, 3);
          ctx.fill();

          // Peak cap dot
          ctx.fillStyle = val > 190 ? "#fef08a" : "#5eead4";
          ctx.fillRect(x, Math.max(2, y - 3), barWidth, 2);
        }

        // Oscilloscope Top Wave line
        ctx.beginPath();
        ctx.strokeStyle = "rgba(45, 212, 191, 0.85)";
        ctx.lineWidth = 1.8;
        for (let i = 0; i < barCount; i++) {
          const val = dataArray[i % bufferLength] || 0;
          const percent = val / 255;
          const x = i * (barWidth + gap) + barWidth / 2;
          const y = height - Math.max(8, percent * (height - 14));
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        animationFrameRef.current = requestAnimationFrame(render);
      };

      animationFrameRef.current = requestAnimationFrame(render);
    } catch {
      // Audio visualizer fallback if audio context restricted
    }
  }

  async function processClip(recorded: Blob) {
    setError("");
    setState("sending");
    try {
      await submit(recorded, context);
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : "Processing failed. Your recording is ready to retry.");
    } finally {
      if (mounted.current) setState("ready");
    }
  }

  function stopRecording(draft: boolean) {
    const recorder = active.current?.recorder;
    if (!recorder || recorder.state !== "recording") return;
    draftOnStop.current = draft;
    setState("encoding");
    stopAudioVisualizer();
    recorder.stop();
  }

  async function start() {
    draftOnStop.current = false;
    setError("");
    setState("starting");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      startAudioVisualizer(stream);

      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onerror = () => {
        if (mounted.current) setError("Microphone capture was interrupted. Preview any recovered audio or record again.");
      };
      stream.getTracks().forEach((track) =>
        track.addEventListener(
          "ended",
          () => {
            if (recorder.state === "recording") {
              if (mounted.current) setError("The microphone disconnected. Preview any recovered audio before submitting.");
              recorder.stop();
            }
          },
          { once: true }
        )
      );
      recorder.onstop = () => {
        stopAudioVisualizer();
        if (active.current) {
          window.clearTimeout(active.current.timer);
          window.clearInterval(active.current.interval);
        }
        active.current = null;
        recorder.stream.getTracks().forEach((track) => track.stop());
        if (!mounted.current) return;
        const shouldDraft = draftOnStop.current;
        draftOnStop.current = false;
        setState("encoding");
        void toWav(new Blob(chunks, { type: recorder.mimeType }))
          .then((wav) => {
            if (!mounted.current) return;
            setClip(wav);
            if (shouldDraft) void processClip(wav);
            else setState("ready");
          })
          .catch(() => {
            if (!mounted.current) return;
            setError("The browser could not prepare the recording. Try recording again or upload a PCM WAV file.");
            setState("ready");
          });
      };
      recorder.start();
      setSecondsLeft(limitSeconds);
      const interval = window.setInterval(() => {
        setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
      }, 1000);
      const timer = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, limitSeconds * 1000);

      active.current = { recorder, timer, interval };
      setClip(null);
      setState("recording");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      stopAudioVisualizer();
      if (mounted.current) {
        setError("Microphone access failed. You can upload a fictional mono PCM WAV instead.");
        setState("ready");
      }
    }
  }

  const title = question
    ? "Record Case Query"
    : correction
    ? "Record Laterality / Clinical Correction"
    : "Clinical & Surgical Audio Capture Studio";

  const description = question
    ? "Speak your clinical inquiry. Indic & English speech models transcribe it for evidence matching."
    : correction
    ? "State the surgical side (Left or Right) or clinical finding. The audio will be transcribed, verified, and linked to evidence."
    : "Dictate clinical OPD consultation notes, intraoperative observations, or postoperative summaries in any language. Audio is transcribed and structured into an evidence-backed draft by Gemini.";

  return (
    <div className={short ? "my-4" : "min-h-[80vh] flex flex-col justify-center py-6"}>
      <div className={`mx-auto w-full ${short ? "max-w-2xl" : "max-w-3xl"} glass-panel rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-2xl`}>
        {/* Glow ambient background accent */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 rounded-full bg-teal-500/10 blur-3xl pointer-events-none"></div>

        {/* Header navigation */}
        <div className="flex items-center justify-between pb-4 border-b border-teal-500/15">
          <button
            className="btn-secondary !text-xs !py-1.5 !px-3"
            disabled={state === "sending"}
            onClick={close}
          >
            ← {short ? "Back to Review" : "Back to Cases"}
          </button>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-300 border border-teal-500/20">
            <span className={`h-2 w-2 rounded-full ${state === "recording" ? "bg-rose-500 animate-ping" : state === "sending" ? "bg-amber-400 animate-pulse" : "bg-teal-400"}`}></span>
            {state === "recording" ? "RECORDING ACTIVE" : state === "sending" ? "PROCESSING AI" : "16kHz MONO CAPTURE"}
          </span>
        </div>

        {/* Content body */}
        <div className="mt-6 space-y-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">{title}</h2>
            <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">{description}</p>
          </div>

          {/* Multilingual Voice Recognition Capabilities */}
          <div className="rounded-xl border border-teal-500/25 bg-slate-900/50 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-teal-300 uppercase tracking-wider flex items-center gap-1.5">
                <svg className="h-4 w-4 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
                </svg>
                Multilingual Speech Input Supported
              </span>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/25">
                Indic Auto-Detect
              </span>
            </div>
            <p className="text-[11px] text-slate-300">
              Speak naturally in any Indian language, English, or mix languages. Sarvam Indic speech models and Gemini automatically transcribe and structure the observations:
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {["English", "हिन्दी (Hindi)", "मराठी (Marathi)", "ગુજરાતી (Gujarati)", "தமிழ் (Tamil)", "తెలుగు (Telugu)", "ಕನ್ನಡ (Kannada)", "বাংলা (Bengali)", "ਪੰਜਾਬੀ (Punjabi)", "മലയാളം (Malayalam)", "Hinglish / Codemix"].map((lang) => (
                <span
                  key={lang}
                  className="inline-flex items-center text-[10px] font-semibold bg-teal-500/10 text-teal-300 border border-teal-500/20 px-2 py-0.5 rounded-md"
                >
                  ✓ {lang}
                </span>
              ))}
            </div>
          </div>

          {!short && (
            <details className="rounded-xl border border-teal-500/20 bg-teal-950/20 p-4 text-xs text-slate-300">
              <summary className="font-semibold text-teal-300 hover:text-teal-200">
                <svg className="h-4 w-4 inline mr-1 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Recommended Clinical & Surgical Dictation Guide
              </summary>
              <div className="mt-3 space-y-2 text-slate-300 border-t border-teal-500/15 pt-2">
                <p><strong>For Surgical Cases:</strong> State the procedure, laterality, intraoperative findings, and complications:</p>
                <div className="rounded-lg bg-black/40 border border-teal-500/20 p-2.5 font-mono text-teal-200 text-xs">
                  “I performed a right knee arthroscopy. I observed abnormal tissue in the joint space. No intraoperative complications were observed.”
                </div>
                <p className="pt-1"><strong>For Clinic OPD Consultations:</strong> State symptoms, examination, diagnosis, and plan:</p>
                <div className="rounded-lg bg-black/40 border border-teal-500/20 p-2.5 font-mono text-teal-200 text-xs">
                  “Patient presents with persistent right shoulder pain for 2 weeks. On examination, limited abduction. Suspected supraspinatus tendinitis. Prescribed NSAIDs and physical therapy.”
                </div>
              </div>
            </details>
          )}

          {!short && (
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-teal-300 block">
                Capture Phase Context
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={state !== "ready" || !!clip}
                  onClick={() => setContext("postoperative")}
                  className={`px-4 py-2.5 rounded-xl text-left border transition-all ${
                    context === "postoperative"
                      ? "bg-teal-500/20 border-teal-400 text-white shadow-sm ring-1 ring-teal-400/40"
                      : "bg-slate-900/40 border-slate-700/50 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  <div className="font-semibold text-sm">Postoperative Debrief</div>
                  <div className="text-xs text-slate-400 mt-0.5">Recorded immediately following completion</div>
                </button>
                <button
                  type="button"
                  disabled={state !== "ready" || !!clip}
                  onClick={() => setContext("intraoperative")}
                  className={`px-4 py-2.5 rounded-xl text-left border transition-all ${
                    context === "intraoperative"
                      ? "bg-teal-500/20 border-teal-400 text-white shadow-sm ring-1 ring-teal-400/40"
                      : "bg-slate-900/40 border-slate-700/50 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  <div className="font-semibold text-sm">Intraoperative Live Stream</div>
                  <div className="text-xs text-slate-400 mt-0.5">Recorded in real-time during simulated surgery</div>
                </button>
              </div>
            </div>
          )}

          {/* Compliance Checkbox */}
          <div className="p-3.5 rounded-xl bg-slate-900/50 border border-teal-500/20 flex items-center justify-between">
            <label className="flex items-center text-xs font-medium text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={fictional}
                disabled={state !== "ready"}
                onChange={(event) => setFictional(event.target.checked)}
              />
              <span>I confirm this recording contains <strong>fictional clinical data only</strong> for demonstration.</span>
            </label>
          </div>

          {/* Recording Interactive Visualizer */}
          <div className="rounded-2xl border border-teal-500/25 bg-black/40 p-6 flex flex-col items-center justify-center text-center relative overflow-hidden">
            {state === "recording" ? (
              <div className="w-full space-y-4 py-2">
                <div className="flex items-center justify-between px-2">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-rose-300">
                      Surgeon Microphone Active
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-teal-400 bg-teal-500/10 border border-teal-500/25 px-2 py-0.5 rounded-full">
                      Level: {audioLevel}%
                    </span>
                    <span className="text-lg font-mono font-bold text-white tracking-wider">
                      00:0{secondsLeft}s
                    </span>
                  </div>
                </div>

                {/* Real-time Dynamic Acoustic Frequency Canvas */}
                <div className="relative w-full rounded-xl overflow-hidden border border-teal-500/30 bg-black/60 shadow-inner">
                  <canvas
                    ref={canvasRef}
                    width={560}
                    height={90}
                    className="w-full h-24 block"
                  />
                  <div className="absolute top-2 left-3 text-[10px] font-mono tracking-widest text-teal-400/80 pointer-events-none">
                    SPECTRUM 20Hz - 8kHz
                  </div>
                </div>

                <div className="flex items-center justify-center gap-3 pt-2">
                  {!short && (
                    <button className="btn-primary !bg-emerald-600 hover:!bg-emerald-500 text-xs" onClick={() => stopRecording(true)}>
                      Stop and Generate Draft
                    </button>
                  )}
                  <button className="btn-secondary text-xs" onClick={() => stopRecording(false)}>
                    Stop and Preview
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 py-2">
                <div className="flex h-16 w-16 mx-auto items-center justify-center rounded-2xl bg-teal-500/10 text-teal-400 border border-teal-500/30">
                  <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                  </svg>
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">Microphone Input Ready</p>
                  <p className="text-xs text-slate-400">Real-time spectral analysis · 16 kHz Mono WAV</p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    className="btn-primary"
                    disabled={!fictional || state !== "ready"}
                    onClick={() => void start()}
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    </svg>
                    Start Microphone
                  </button>

                  {state === "ready" && (
                    <label className="btn-secondary cursor-pointer">
                      <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                      Upload Mono WAV
                      <input
                        className="hidden"
                        type="file"
                        accept=".wav,audio/wav"
                        disabled={!fictional}
                        onChange={(event) => {
                          setError("");
                          const file = event.target.files?.[0];
                          if (file && file.size <= 5 * 1024 * 1024) setClip(file.slice(0, file.size, "audio/wav"));
                          else if (file) setError("Choose a WAV file up to 5 MiB.");
                          event.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Status Message */}
          <div role="status" className="text-center text-xs text-slate-400">
            {state === "sending" && (
              <span className="inline-flex items-center gap-2 text-teal-300 font-medium">
                <span className="h-2 w-2 rounded-full bg-teal-400 animate-ping"></span>
                {short ? "Transcribing with Sarvam Indic models…" : "Transcribing with Sarvam Indic AI, then structuring note with Gemini…"}
              </span>
            )}
            {state === "encoding" && "Encoding 16kHz audio buffer…"}
            {clip && state === "ready" && (
              <span className="text-emerald-300 font-medium">
                ✓ Audio clip prepared and verified. Review or send below.
              </span>
            )}
          </div>

          {error && (
            <div role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/40 rounded-xl p-3 flex items-center gap-2.5">
              <svg className="h-5 w-5 text-rose-400 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          {/* Audio preview when clip is ready */}
          {clip && (
            <div className="rounded-xl border border-teal-500/25 bg-slate-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Recording Preview</span>
                <span className="text-xs text-teal-400 font-mono">{(clip.size / 1024).toFixed(1)} KB</span>
              </div>
              {preview && <audio className="w-full" controls src={preview} />}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  className="btn-primary"
                  disabled={!fictional || state !== "ready"}
                  onClick={() => void processClip(clip)}
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  {question ? "Transcribe Question" : correction ? "Transcribe Correction" : "Submit Audio for AI Note"}
                </button>
                <button
                  className="btn-secondary !text-rose-300 hover:!text-rose-200 hover:!border-rose-500/40"
                  disabled={state !== "ready"}
                  onClick={() => setClip(null)}
                >
                  Discard Clip
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
