import { speaks } from './speaks.ts';

interface Word {
  readonly lang: string;
  readonly text: string;
  readonly pitch?: number;
}

const scream: Word = { lang: 'it', text: 'aaaaaaaaaaaaa', pitch: 2 };

/** Clicks within `RAGE` ms that make the logo scream. */
const SCREAM_AT = 5;
const RAGE = 1500;

/** The wordmark's width in the logo's units: a word is narrowed as the wordmark is, and squeezed into it. */
const WORDMARK = 182.5;

const SHOW = 2000;

const shake: Array<Keyframe> = [-12, 10, -8, 6, -3, 0].map((deg) => ({ rotate: `${deg}deg` }));

const turns = (...degs: Array<number>): Array<Keyframe> =>
  degs.map((deg) => ({ transform: `rotate(${deg}deg)` }));

/** Each lip's angles: a syllable opens the mouth and shuts it; a scream holds it wide and trembles. */
const syllable = { upper: turns(0, 14, 0), lower: turns(0, -18, 0) };
const yell = { upper: turns(20, 24, 20), lower: turns(-26, -32, -26) };

/** A scream jumps with each syllable. */
const jump: Array<Keyframe> = [0, -4, 0].map((px) => ({ translate: `0 ${px}px` }));

/** Speaks the word, then calls `done`. */
function say({ lang, text, pitch = 1 }: Word, done: () => void): void {
  if (!('speechSynthesis' in globalThis)) {
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.pitch = pitch;
  utterance.addEventListener('end', done);
  utterance.addEventListener('error', done);
  speechSynthesis.speak(utterance);
}

function write(word: SVGTextElement, { lang, text }: Word): void {
  word.removeAttribute('textLength');
  // The wordmark is narrower than Geist: its own name sets the ratio
  word.textContent = 'PARLA';
  const narrow = WORDMARK / word.getComputedTextLength();
  word.setAttribute('lang', lang);
  word.textContent = text.toLocaleUpperCase(lang);
  const width = Math.min(word.getComputedTextLength() * narrow, WORDMARK);
  word.setAttribute('textLength', String(width));
  word.setAttribute('lengthAdjust', 'spacingAndGlyphs');
}

/** The logo's easter egg: "parla" is Italian for "speaks", so a click says it in another language. */
export function babbleOnClick({ logo, word }: { logo: HTMLElement; word: SVGTextElement }): void {
  const lips = {
    upper: logo.querySelector('.home-upper-lip'),
    lower: logo.querySelector('.home-lower-lip'),
  };
  let last = -1;
  let recent: Array<number> = [];
  let back: ReturnType<typeof setTimeout> | undefined;
  logo.addEventListener('click', (event) => {
    recent = [...recent.filter((at) => event.timeStamp - at < RAGE), event.timeStamp];
    // Italian first, then never the same language twice in a row
    last =
      last === -1
        ? 0
        : (last + 1 + Math.floor(Math.random() * (speaks.length - 1))) % speaks.length;
    const [lang, text] = speaks[last];
    const screaming = recent.length >= SCREAM_AT;
    const spoken = screaming ? scream : { lang, text };
    write(word, spoken);
    logo.dataset.speaking = '';

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouth = screaming ? yell : syllable;
    for (const animation of logo.getAnimations({ subtree: true })) {
      animation.cancel();
    }
    const timing = { duration: screaming ? 120 : 340, iterations: Infinity };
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
            : []),
        ];

    const hush = (): void => {
      for (const animation of talking) {
        animation?.cancel();
      }
    };
    say(spoken, hush);
    clearTimeout(back);
    back = setTimeout(() => {
      hush();
      delete logo.dataset.speaking;
    }, SHOW);
  });
}
