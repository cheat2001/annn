const KHMER = /[\u1780-\u17ff]/g;

export const canSpeak = () =>
  'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

/**
 * The voices on this computer. Some systems also offer voices that send the text to a
 * server, which ANNN never uses. The list can take a moment to arrive.
 */
export async function loadVoices(patience = 4000): Promise<SpeechSynthesisVoice[]> {
  if (!canSpeak()) return [];
  const until = Date.now() + patience;
  for (;;) {
    const voices = speechSynthesis.getVoices();
    if (voices.length > 0) return voices.filter(({ localService }) => localService);
    if (Date.now() > until) return [];
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** The main part of a language code, such as "en" of "en-GB" or "en_GB". */
export const mainLanguage = (code: string) => code.toLowerCase().split(/[-_]/)[0]!;

/** Books often forget to say that a passage is Khmer, but its letters always do. */
export function languageOf(text: string, declared: string): string {
  const khmer = text.match(KHMER)?.length ?? 0;
  if (khmer > text.replace(/\s/g, '').length / 3) return 'km';
  const language = mainLanguage(declared);
  // Latin letters in a Khmer book are most often English.
  return language === '' || language === 'km' || language === 'und' ? 'en' : language;
}

export function voicesFor(
  voices: SpeechSynthesisVoice[],
  language: string,
): SpeechSynthesisVoice[] {
  return voices.filter(({ lang }) => mainLanguage(lang) === language);
}

/** The reader's choice for a language, or the system's, or any that can say it. */
export function chooseVoice(
  voices: SpeechSynthesisVoice[],
  language: string,
  chosen: Record<string, string>,
): SpeechSynthesisVoice | undefined {
  const able = voicesFor(voices, language);
  const local = navigator.language.replace('_', '-').toLowerCase();
  return (
    able.find(({ voiceURI }) => voiceURI === chosen[language]) ??
    able.find((voice) => voice.default) ??
    able.find(({ lang }) => lang.replace('_', '-').toLowerCase() === local) ??
    able[0]
  );
}
