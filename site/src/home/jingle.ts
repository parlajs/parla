/** A rising C major chord, in Hz. */
const NOTES = [1046.5, 1318.5, 1568, 2093];

/** Seconds between two notes, and how long each rings. */
const STEP = 0.07;
const RING = 0.45;

const VOLUME = 0.12;

/** Rings a few small bells; the browser allows it only from a click or a key. */
export function jingle(): void {
  const audio = new AudioContext();
  for (const [index, note] of NOTES.entries()) {
    const at = audio.currentTime + index * STEP;
    const bell = new OscillatorNode(audio, { type: 'triangle', frequency: note });
    const gain = new GainNode(audio, { gain: 0 });
    // A ramp up from silence, as a sudden start clicks
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(VOLUME, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + RING);
    bell.connect(gain).connect(audio.destination);
    bell.start(at);
    bell.stop(at + RING);
    if (index === NOTES.length - 1) {
      bell.addEventListener('ended', () => {
        void audio.close();
      });
    }
  }
}
