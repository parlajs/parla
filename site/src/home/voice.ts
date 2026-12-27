import { playClip, stopClip } from './clips.ts';

export interface Spoken {
  readonly lang: string;
  readonly text: string;
  readonly pitch?: number;
  /** The name of its clip. */
  readonly clip: string;
}

interface Listeners {
  readonly start: () => void;
  readonly end: () => void;
}

/** Milliseconds after a cancel in which Chrome may lose a word. */
const SETTLE = 50;

/** What speaks or is about to: the events of any other are late ones. */
let current: SpeechSynthesisUtterance | undefined;

let settling: ReturnType<typeof setTimeout> | undefined;

/** Stops the browser's voice, returning whether it was speaking. */
function hush(): boolean {
  clearTimeout(settling);
  current = undefined;
  if (!('speechSynthesis' in globalThis)) {
    return false;
  }
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  speechSynthesis.cancel();
  return busy;
}

/** Speaks the word with the browser's voice, `wait` ms from now. */
function speak(
  { lang, text, pitch = 1 }: Spoken,
  { start, end, wait }: Listeners & { wait: number },
): void {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.pitch = pitch;
  current = utterance;
  let started = false;
  const begin = (): void => {
    if (current === utterance && !started) {
      started = true;
      start();
    }
  };
  const finish = (): void => {
    if (current === utterance) {
      begin();
      end();
    }
  };
  utterance.addEventListener('start', begin);
  utterance.addEventListener('end', finish);
  utterance.addEventListener('error', finish);
  settling = setTimeout(() => {
    speechSynthesis.speak(utterance);
  }, wait);
}

/** Says the word with its clip, or the browser's voice until that loads, calling `start` as it starts and `end` after. */
export function say(word: Spoken, { start, end }: Listeners): void {
  stopClip();
  const wait = hush() ? SETTLE : 0;
  if (playClip(word.clip, end) || !('speechSynthesis' in globalThis)) {
    start();
  } else {
    speak(word, { start, end, wait });
  }
}
