import { drawWord } from '@parlajs/site-kit/logo/letters.ts';
import { SAY, speaks } from '@parlajs/site-kit/logo/speaks.ts';

import { jingle } from './jingle.ts';

interface Word {
  readonly lang: string;
  readonly text: string;
  /** What is written, where not all that is said. */
  readonly written?: string;
  readonly pitch?: number;
}

const scream: Word = { lang: 'it', text: 'aaaaaaaaaaaaa', written: 'aaaaaaa', pitch: 2 };

/** Clicks within `RAGE` ms that make the logo scream. */
const SCREAM_AT = 5;
const RAGE = 1500;

const SHOW = 2000;

const shake: Array<Keyframe> = [-12, 10, -8, 6, -3, 0].map((deg) => ({ rotate: `${deg}deg` }));

const turns = (...degs: Array<number>): Array<Keyframe> =>
  degs.map((deg) => ({ transform: `rotate(${deg}deg)` }));

/** Each lip's angles: a syllable opens the mouth and shuts it; a scream holds it wide and trembles. */
const syllable = { upper: turns(0, 14, 0), lower: turns(0, -18, 0) };
const yell = { upper: turns(20, 24, 20), lower: turns(-26, -32, -26) };

/** A voice says a word in about 250 ms plus 150 per syllable, as macOS's do. */
const syllableMs = (syllables: number): number => (250 + 150 * syllables) / syllables;

/** Speech swells the bubble with each syllable. */
const swell: Array<Keyframe> = ['1 1', '1.04 1.06', '1 1'].map((scale) => ({ scale }));

/** A scream jumps with each syllable. */
const jump: Array<Keyframe> = [0, -4, 0].map((px) => ({ translate: `0 ${px}px` }));

/** The word in the hero's bubble: its first word's animation keeps the time for all of them. */
function shown(): number {
  const time = document.querySelector('.home-speaks .say')?.getAnimations()[0]?.currentTime;
  return typeof time === 'number' ? Math.floor(time / (SAY * 1000)) % speaks.length : 0;
}

/** Loading a voice takes about 600 ms; one that never reports back is waited for no longer. */
const WARM = 1500;

/** Set while a voice loads: speaks the last word asked for meanwhile. */
let waiting: { speak?: () => void } | undefined;

/** Loads the language's voice with a silent word, which browsers allow only from a click or a key. */
function warmUp(lang: string): void {
  if (!('speechSynthesis' in globalThis)) {
    return;
  }
  const warming: { speak?: () => void } = {};
  waiting = warming;
  const done = (): void => {
    if (waiting === warming) {
      waiting = undefined;
      warming.speak?.();
    }
  };
  const silence = new SpeechSynthesisUtterance(' ');
  silence.lang = lang;
  silence.volume = 0;
  silence.addEventListener('end', done);
  silence.addEventListener('error', done);
  speechSynthesis.speak(silence);
  setTimeout(done, WARM);
}

/** Speaks the word, calling `start` as the voice starts, or at once without one, and `end` after. */
function say(
  { lang, text, pitch = 1 }: Word,
  { start, end }: { start: () => void; end: () => void },
): void {
  if (!('speechSynthesis' in globalThis)) {
    start();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.pitch = pitch;
  utterance.addEventListener('start', start);
  utterance.addEventListener('end', end);
  utterance.addEventListener('error', () => {
    start();
    end();
  });
  const speak = (): void => {
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  };
  // Cancelling a voice that still loads can hang Chrome's speech
  if (waiting) {
    waiting.speak = speak;
  } else {
    speak();
  }
}

/** Writes the word as the wordmark is drawn, or in a font for a script without drawn letters. */
function write(logo: HTMLElement, { lang, text, written = text }: Word): void {
  const shout = written.toLocaleUpperCase(lang);
  const drawn = drawWord(shout);
  const paths = (drawn?.letters ?? []).map(({ x, line }) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', line);
    path.setAttribute('transform', `translate(${x})`);
    return path;
  });
  logo.querySelector('.home-word.home-letters')?.replaceChildren(...paths);
  const word = logo.querySelector('.home-word.home-script');
  word?.setAttribute('lang', lang);
  word?.replaceChildren(drawn ? '' : shout);
}

/** The logo's easter egg: "parla" is Italian for "speaks", so a click says it in the bubble's language. */
export function babbleOnClick(logo: HTMLElement): void {
  const bubble = logo.querySelector('.home-bubble');
  const lips = {
    upper: logo.querySelector('.home-upper-lip'),
    lower: logo.querySelector('.home-lower-lip'),
  };
  let recent: Array<number> = [];
  let back: ReturnType<typeof setTimeout> | undefined;
  let last = -1;
  let lastAt = -Infinity;
  let rung = false;
  // Starts the speech engine, which the first word would otherwise wait ~300 ms for
  if ('speechSynthesis' in globalThis) {
    speechSynthesis.getVoices();
  }
  logo.addEventListener('click', (event) => {
    recent = [...recent.filter((at) => event.timeStamp - at < RAGE), event.timeStamp];
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The first click only rings, which leaves time to load the voice for the next
    if (!rung) {
      rung = true;
      jingle();
      warmUp(speaks[shown()][0]);
      if (!still) {
        logo.animate(shake, { duration: 500, easing: 'ease-out' });
      }
      return;
    }
    // Quick clicks run ahead of the bubble, which holds a word for 2 s, rather than repeat it
    const now = shown();
    const ahead = (last - now + speaks.length) % speaks.length < speaks.length / 2;
    last = event.timeStamp - lastAt < SHOW && ahead ? (last + 1) % speaks.length : now;
    lastAt = event.timeStamp;
    const [lang, text, syllables] = speaks[last];
    const screaming = recent.length >= SCREAM_AT;
    const spoken = screaming ? scream : { lang, text };
    write(logo, spoken);
    logo.dataset.speaking = '';

    const mouth = screaming ? yell : syllable;
    for (const animation of logo.getAnimations({ subtree: true })) {
      animation.cancel();
    }
    const timing = screaming
      ? { duration: 120, iterations: Infinity }
      : { duration: syllableMs(syllables), iterations: syllables, easing: 'ease-in-out' };
    const talking = still
      ? []
      : [
          lips.upper?.animate(mouth.upper, timing),
          lips.lower?.animate(mouth.lower, timing),
          ...(screaming
            ? [
                logo.animate(shake, { duration: 500, easing: 'ease-out' }),
                logo.animate(jump, timing),
              ]
            : [bubble?.animate(swell, timing)]),
        ];
    for (const animation of talking) {
      animation?.pause();
    }

    const hush = (): void => {
      for (const animation of talking) {
        animation?.cancel();
      }
    };
    say(spoken, {
      start: () => {
        for (const animation of talking) {
          animation?.play();
        }
      },
      // A word's mouth runs its syllables out; a scream's has none to count
      end: () => {
        if (screaming) {
          hush();
        }
      },
    });
    clearTimeout(back);
    back = setTimeout(() => {
      hush();
      delete logo.dataset.speaking;
    }, SHOW);
  });
}
