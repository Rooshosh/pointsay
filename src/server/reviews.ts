/** Finished reviews, in memory only. A waiting agent gets the next one. */
import type { Review, Token } from '../shared/types.js';

const KEEP = 20;

interface Kept {
  review: Review;
  /** The person is still looking it over. */
  open: boolean;
  /** Copied, or fetched by an agent. */
  taken: boolean;
}

export class Reviews {
  private readonly kept: Kept[] = [];
  private readonly waiting = new Set<(review: Review) => void>();

  get agentsWaiting(): number {
    return this.waiting.size;
  }

  /** One that is written down again takes the place of the first try. */
  add(review: Review): void {
    this.discard(review.id);
    this.kept.push({ review, open: true, taken: false });
    if (this.kept.length > KEEP) this.kept.shift();
  }

  get(id: string): Review | undefined {
    return this.find(id)?.review;
  }

  last(): Review | undefined {
    const last = this.kept.at(-1);
    if (last) last.taken = true;
    return last?.review;
  }

  /** The person corrected a word or removed a mark. */
  correct(id: string, tokens: Token[]): Review | undefined {
    const kept = this.find(id);
    if (!kept) return undefined;
    const used = new Set(tokens.map(token => ('mark' in token ? token.mark : 0)));
    kept.review = { ...kept.review, tokens, marks: kept.review.marks.filter(mark => used.has(mark.number)) };
    return kept.review;
  }

  copied(id: string): void {
    const kept = this.find(id);
    if (!kept) return;
    kept.open = false;
    kept.taken = true;
  }

  discard(id: string): void {
    const index = this.kept.findIndex(kept => kept.review.id === id);
    if (index >= 0) this.kept.splice(index, 1);
  }

  /** The person is done with it, so an agent may have it. */
  send(id: string): void {
    const kept = this.find(id);
    if (!kept) return;
    kept.open = false;
    if (!this.waiting.size) return;
    kept.taken = true;
    for (const resolve of [...this.waiting]) resolve(kept.review);
  }

  /** @returns the oldest review nobody has had yet, or the next one, or nothing when the time is up */
  next(milliseconds: number, signal: AbortSignal): Promise<Review | undefined> {
    const ready = this.kept.find(kept => !kept.taken && !kept.open);
    if (ready) {
      ready.taken = true;
      return Promise.resolve(ready.review);
    }
    return new Promise(resolve => {
      const done = (review?: Review) => {
        clearTimeout(timer);
        this.waiting.delete(done);
        signal.removeEventListener('abort', stop);
        resolve(review);
      };
      const stop = () => done();
      const timer = setTimeout(stop, milliseconds);
      signal.addEventListener('abort', stop);
      this.waiting.add(done);
    });
  }

  private find(id: string): Kept | undefined {
    return this.kept.find(kept => kept.review.id === id);
  }
}
