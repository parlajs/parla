import type { Model } from 'messageformat';

type Part = Model.Pattern[number];

export const hasMarkup = (msg: Model.SelectMessage): boolean =>
  msg.variants.some((v) =>
    v.value.some((part) => typeof part === 'object' && part.type === 'markup'),
  );

/**
 * Patterns as numbers to compare: text as code points, any other part as `-1 - id`. Rich text
 * keeps each text part whole, as `$.rich` gets the variant's parts.
 */
export class Atoms {
  private readonly ids = new Map<string, number>();
  /** The converter repeats one object in every variant: found by identity, no JSON written. */
  private readonly seen = new Map<Part, number>();
  private readonly parts: Array<Part> = [];
  private readonly rich: boolean;

  constructor(rich: boolean) {
    this.rich = rich;
  }

  private id(part: Part): number {
    let id = this.seen.get(part);
    if (id === undefined) {
      const key = JSON.stringify(part);
      id = this.ids.get(key) ?? this.parts.length;
      if (id === this.parts.length) {
        this.ids.set(key, id);
        this.parts.push(part);
      }
      this.seen.set(part, id);
    }
    return -1 - id;
  }

  of(pattern: Model.Pattern): Int32Array {
    const out: Array<number> = [];
    for (const part of pattern) {
      if (typeof part !== 'string' || this.rich) {
        out.push(this.id(part));
      } else {
        // Code points: a cut between a surrogate pair's halves would write each alone.
        for (const char of part) {
          out.push(char.codePointAt(0) as number);
        }
      }
    }
    return Int32Array.from(out);
  }

  pattern(atoms: Int32Array): Model.Pattern {
    const out: Model.Pattern = [];
    let text = '';
    for (const atom of atoms) {
      if (atom >= 0) {
        text += String.fromCodePoint(atom);
      } else {
        out.push(...(text ? [text] : []), this.parts[-1 - atom] as Part);
        text = '';
      }
    }
    return text ? [...out, text] : out;
  }

  /** Whether each markup the atoms open, they close, and close none they did not open. */
  balanced(atoms: Int32Array): boolean {
    const open: Array<string> = [];
    for (const atom of atoms) {
      const part = atom < 0 ? this.parts[-1 - atom] : undefined;
      if (typeof part === 'object' && part.type === 'markup' && part.kind !== 'standalone') {
        if (part.kind === 'open') {
          open.push(part.name);
        } else if (open.pop() !== part.name) {
          return false;
        }
      }
    }
    return open.length === 0;
  }
}
