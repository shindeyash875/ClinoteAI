export type SupportedLanguage = {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  bcp47: string;
};

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", flag: "🇮🇳", bcp47: "hi-IN" },
  { code: "mr", name: "Marathi", nativeName: "मराठी", flag: "🇮🇳", bcp47: "mr-IN" },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", flag: "🇮🇳", bcp47: "gu-IN" },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", flag: "🇮🇳", bcp47: "ta-IN" },
  { code: "te", name: "Telugu", nativeName: "తెలుగు", flag: "🇮🇳", bcp47: "te-IN" },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", flag: "🇮🇳", bcp47: "kn-IN" },
  { code: "bn", name: "Bengali", nativeName: "বাংলা", flag: "🇮🇳", bcp47: "bn-IN" },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", flag: "🇮🇳", bcp47: "pa-IN" },
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം", flag: "🇮🇳", bcp47: "ml-IN" },
  { code: "en", name: "English (Plain)", nativeName: "English", flag: "🌐", bcp47: "en-IN" },
];

export function languageForReport(locale: string): SupportedLanguage {
  return SUPPORTED_LANGUAGES.find((language) => language.bcp47 === locale)
    ?? { code: locale.split("-")[0], name: locale, nativeName: locale, flag: "", bcp47: locale };
}

export function findLocalVoice(locale: string): SpeechSynthesisVoice | undefined {
  if (!("speechSynthesis" in window)) return undefined;
  const language = locale.split("-")[0].toLowerCase();
  return window.speechSynthesis.getVoices().find(
    (voice) => voice.localService && voice.lang.split("-")[0].toLowerCase() === language,
  );
}