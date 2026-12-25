import { speaks } from '@parlajs/site-kit/logo/speaks.ts';

import { loadClips, playClip, stopClip } from './clips.ts';

export interface Spoken {
  readonly lang: string;
  readonly text: string;
  readonly pitch?: number;
  /** The clip that says it while its language's voice loads. */
  readonly clip?: string;
  /** Whether a person made the clip, which no voice then replaces. */
  readonly recorded?: boolean;
}

/** Milliseconds after a cancel in which Chrome may lose a word. */
const SETTLE = 50;

/** Languages whose voice has spoken: it takes up to 500 ms to load, once. */
const loaded = new Set<string>();

/** Languages whose voice failed, or that have none. */
const voiceless = new Set<string>();

/** Whether what speaks is silence, to load a voice. */
let loading = false;

/** What speaks or is about to: the events of any other are late ones. */
let current: SpeechSynthesisUtterance | undefined;

let settling: ReturnType<typeof setTimeout> | undefined;

/** Loads the clips, and starts the speech engine, which a word without one would wait ~300 ms for. */
export function loadSpeech(): void {
  void loadClips();
  if ('speechSynthesis' in globalThis) {
    speechSynthesis.getVoices();
  }
}

/** Makes `lang`'s utterance the current one, calling `done` once it ends or fails, unless replaced. */
function utter({ lang, text }: Spoken, done: () => void): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  current = utterance;
  const finish = (languages: Set<string>): void => {
    if (current === utterance) {
      languages.add(lang);
      done();
    }
  };
  utterance.addEventListener('end', () => {
    const spoke = speechSynthesis.getVoices().some((voice) => voice.lang.startsWith(lang));
    finish(spoke ? loaded : voiceless);
  });
  utterance.addEventListener('error', () => {
    finish(voiceless);
  });
  return utterance;
}

/** Stops what speaks, and calls `then` once Chrome loses no word. */
function hushThen(then: () => void): void {
  clearTimeout(settling);
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  speechSynthesis.cancel();
  if (busy) {
    settling = setTimeout(then, SETTLE);
  } else {
    then();
  }
}

/** Loads the voices left, in the bubble's order from `lang`, with a silent word each. */
function loadVoices(lang: string): void {
  const at = speaks.findIndex(([each]) => each === lang) + 1;
  const next = [...speaks.slice(at), ...speaks.slice(0, at)].find(
    ([each]) => !loaded.has(each) && !voiceless.has(each),
  );
  loading = next !== undefined;
  if (next) {
    const silence = utter({ lang: next[0], text: ' ' }, () => {
      loadVoices(next[0]);
    });
    silence.volume = 0;
    speechSynthesis.speak(silence);
  }
}

/** Says the word with its clip, unless its language's voice, better than a model's, has loaded. */
function sayClip({ lang, clip, recorded = false }: Spoken, end: () => void): boolean {
  if (clip === undefined || (loaded.has(lang) && !recorded) || !playClip(clip, end)) {
    return false;
  }
  // Voices go on loading meanwhile, or quick clicks would keep them from it
  if (!loading && 'speechSynthesis' in globalThis) {
    current = undefined;
    loading = true;
    hushThen(() => {
      loadVoices(lang);
    });
  }
  return true;
}

/** Speaks the word, calling `start` as the voice starts, or at once without one, and `end` after. */
export function say(word: Spoken, { start, end }: { start: () => void; end: () => void }): void {
  stopClip();
  if (sayClip(word, end)) {
    start();
    return;
  }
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

  loading = false;
  hushThen(() => {
    speechSynthesis.speak(utterance);
  });
}
