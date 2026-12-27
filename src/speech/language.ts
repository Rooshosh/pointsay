/**
 * Finds out which language somebody speaks. A few words are not enough for a small model: a French review was once taken
 * for English from its first two seconds. So the pieces of a recording vote, until one language is clearly ahead.
 */

/** For each language code how likely it is, as a logarithm. */
export type Likelihood = Record<string, number>;

/** What it counts that the browser asks for a language. A small model mistakes Norwegian for its neighbours otherwise. */
const ASKED_FOR = 2;
/** So far ahead of the second, 20 times as likely, nobody needs to be asked any more. */
const CLEAR = 3;
/** Pieces of 7 s or more. Who has not become clear by then speaks two languages. */
const MOST = 4;

export class LanguageFinder {
  private readonly sums: Likelihood = {};
  private asked = 0;
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly ask: (sound: Float32Array) => Promise<Likelihood>,
    private readonly likely: string[],
    /** Said by the person, so nothing is asked. */
    private fixed?: string,
  ) {}

  /** Lets a piece vote if that is still needed. @returns the best guess after it */
  hear(sound: Float32Array): Promise<string> {
    const heard = this.last.then(async () => {
      if (!this.isClear) this.count(await this.ask(sound));
      return this.best;
    });
    // When the model is out of reach, the next piece may have more luck.
    this.last = heard.catch(() => {});
    return heard;
  }

  /** The person knows best. */
  fix(language: string): void {
    this.fixed = language;
  }

  get best(): string {
    return this.fixed ?? this.ranked[0]?.[0] ?? '';
  }

  private get isClear(): boolean {
    if (this.fixed || this.asked >= MOST) return true;
    const [first, second] = this.ranked;
    return !!first && first[1] - (second?.[1] ?? -Infinity) >= CLEAR;
  }

  private get ranked(): [string, number][] {
    const scores = Object.entries(this.sums).map(([code, sum]): [string, number] => [code, sum + (this.likely.includes(code) ? ASKED_FOR : 0)]);
    return scores.sort(([, a], [, b]) => b - a);
  }

  private count(likelihood: Likelihood): void {
    this.asked++;
    for (const [code, value] of Object.entries(likelihood)) this.sums[code] = (this.sums[code] ?? 0) + value;
  }
}
