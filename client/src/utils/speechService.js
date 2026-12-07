/**
 * Web Speech Synthesis Helper (EN / ES) with overlap prevention
 */

export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function stopSpeaking() {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakText(text, { language = 'en', volume = 0.9, rate = 1.02, interrupt = true } = {}) {
  if (!isSpeechSupported() || !text || !String(text).trim()) return false;
  try {
    if (interrupt) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(String(text).trim());
    utterance.lang = language === 'es' ? 'es-ES' : 'en-US';
    utterance.volume = Math.max(0, Math.min(1, Number(volume) || 0.9));
    utterance.rate = rate;

    const voices = window.speechSynthesis.getVoices?.() || [];
    const targetPrefix = language === 'es' ? 'es' : 'en';
    const match = voices.find((v) => v.lang?.toLowerCase().startsWith(targetPrefix));
    if (match) {
      utterance.voice = match;
    }

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

