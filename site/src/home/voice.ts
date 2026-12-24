import { speaks } from '@parlajs/site-kit/logo/speaks.ts';

export interface Spoken {
  readonly lang: string;
  readonly text: string;
  readonly pitch?: number;
}

/** Milliseconds after a cancel in which Chrome may lose a word. */
const SETTLE = 50;

/** Languages whose voice has spoken: it takes up to 500 ms to load, once. */
const loaded = new Set<string>();

/** What speaks or is about to: the events of any other are late ones. */
let current: SpeechSynthesisUtterance | undefined;

let settling: ReturnType<typeof setTimeout> | undefined;

/** Starts the speech engine, which the first word would otherwise wait ~300 ms for. */
export function startEngine(): void {
  if ('speechSynthesis' in globalThis) {
    speechSynthesis.getVoices();
  }
}

/** Makes `lang`'s utterance the current one, calling `done` once it ends or fails, unless replaced. */
function utter({ lang, text }: Spoken, done: () => void): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  current = utterance;
  const finish = (): void => {
    if (current === utterance) {
      loaded.add(lang);
      done();
    }
  };
  utterance.addEventListener('end', finish);
  utterance.addEventListener('error', finish);
  return utterance;
}

/** Loads the voices left, in the bubble's order from `lang`, with a silent word each. */
function loadVoices(lang: string): void {
  const at = speaks.findIndex(([each]) => each === lang) + 1;
  const next = [...speaks.slice(at), ...speaks.slice(0, at)].find(([each]) => !loaded.has(each));
  if (next) {
    const silence = utter({ lang: next[0], text: ' ' }, () => {
      loadVoices(next[0]);
    });
    silence.volume = 0;
    speechSynthesis.speak(silence);
  }
}

/** Speaks the word, calling `start` as the voice starts, or at once without one, and `end` after. */
export function say(word: Spoken, { start, end }: { start: () => void; end: () => void }): void {
  if (!('speechSynthesis' in globalThis)) {
    start();
    return;
  }
  let started = false;
  const begin = (): void => {
    if (!started) {
      started = true;
      start();
    }
  };
  const utterance = utter(word, () => {
    begin();
    end();
    // Only now, as browsers let a page speak only after a click
    loadVoices(word.lang);
  });
  utterance.pitch = word.pitch ?? 1;
  utterance.addEventListener('start', () => {
    if (current === utterance) {
      begin();
    }
  });

  clearTimeout(settling);
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  speechSynthesis.cancel();
  if (busy) {
    settling = setTimeout(() => {
      speechSynthesis.speak(utterance);
    }, SETTLE);
  } else {
    speechSynthesis.speak(utterance);
  }
}
