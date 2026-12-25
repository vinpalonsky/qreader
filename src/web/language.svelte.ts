import { followLanguage, pickLanguage, type Language } from "../engine/language";

const SAVED = "language";

function read(): string | null {
  try {
    return localStorage.getItem(SAVED);
  } catch {
    return null; // Some browsers block it in private windows.
  }
}

const chosen = $state<{ language: Language }>({ language: pickLanguage(read(), navigator.languages) });
// Reading it through this function lets Svelte update every text when it changes.
followLanguage(() => chosen.language);

/** Remembered on this device only, and only once someone chooses. */
export function chooseLanguage(language: Language) {
  chosen.language = language;
  try {
    localStorage.setItem(SAVED, language);
  } catch {
    // It still works until the page closes.
  }
}
