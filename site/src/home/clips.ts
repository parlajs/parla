const urls = import.meta.glob<string>('./clips/*.mp3', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

interface Clip {
  readonly buffer: AudioBuffer;
  /** Seconds of silence it opens with, which an MP3 always has. */
  readonly silence: number;
}

/** The clips ready to play, by name. */
const clips = new Map<string, Clip>();

let context: AudioContext | undefined;

let playing: AudioBufferSourceNode | undefined;

async function loadClip(path: string, url: string): Promise<void> {
  const response = await fetch(url, { priority: 'low' });
  // An offline context decodes before a click, where an `AudioContext` would warn
  const decoder = new OfflineAudioContext(1, 1, 44_100);
  const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
  const first = buffer.getChannelData(0).findIndex((sample) => Math.abs(sample) > 0.01);
  clips.set(path.slice('./clips/'.length, -'.mp3'.length), {
    buffer,
    silence: Math.max(0, first / buffer.sampleRate),
  });
}

/** Loads every clip; one that fails is left to the browser's voice. */
export async function loadClips(): Promise<void> {
  if ('OfflineAudioContext' in globalThis) {
    await Promise.allSettled(Object.entries(urls).map(async ([path, url]) => loadClip(path, url)));
  }
}

/** Opens the sound output, which takes Chrome up to 200 ms the first time; only in a user's gesture. */
export function openOutput(): void {
  context ??= new AudioContext();
  // Safari suspends it when the page is left
  void context.resume();
}

export function stopClip(): void {
  playing?.stop();
  playing = undefined;
}

/** Plays the clip and calls `end` after, unless stopped. Returns `false` where it has not loaded. */
export function playClip(name: string, end: () => void): boolean {
  const clip = clips.get(name);
  openOutput();
  if (!clip || !context) {
    return false;
  }
  const source = new AudioBufferSourceNode(context, { buffer: clip.buffer });
  source.connect(context.destination);
  source.addEventListener('ended', () => {
    if (playing === source) {
      playing = undefined;
      end();
    }
  });
  source.start(0, clip.silence);
  playing = source;
  return true;
}
