/** Turns sound of any rate into 16 kHz, piece by piece, with a windowed sinc filter so that nothing folds back. */
export const RATE = 16_000;
const HALF_WIDTH = 16;

export class Resampler {
  private readonly step: number;
  private readonly cutoff: number;
  private kept = new Float32Array(HALF_WIDTH);
  /** Where the next output sample lies in `kept`. */
  private position = HALF_WIDTH;

  constructor(readonly from: number) {
    this.step = from / RATE;
    this.cutoff = Math.min(1, RATE / from) * 0.95;
  }

  push(input: Float32Array): Float32Array {
    if (this.from === RATE) return input;
    const all = new Float32Array(this.kept.length + input.length);
    all.set(this.kept);
    all.set(input, this.kept.length);

    const count = Math.max(0, Math.ceil((all.length - HALF_WIDTH - this.position) / this.step));
    const output = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      output[i] = this.at(all, this.position);
      this.position += this.step;
    }
    const drop = Math.max(0, Math.floor(this.position) - HALF_WIDTH);
    this.kept = all.slice(drop);
    this.position -= drop;
    return output;
  }

  private at(samples: Float32Array, position: number): number {
    const middle = Math.floor(position);
    let sum = 0;
    let weights = 0;
    for (let i = middle - HALF_WIDTH + 1; i <= middle + HALF_WIDTH; i++) {
      const distance = i - position;
      const x = Math.PI * distance * this.cutoff;
      const window = 0.5 + 0.5 * Math.cos((Math.PI * distance) / HALF_WIDTH);
      const weight = (x === 0 ? 1 : Math.sin(x) / x) * window;
      sum += weight * (samples[i] ?? 0);
      weights += weight;
    }
    return sum / weights;
  }
}
