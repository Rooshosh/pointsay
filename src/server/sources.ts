import type { Target } from '../shared/types.js';
export class Sources {
  constructor(private readonly target: URL, private readonly folder: string) {}
  async resolve(target: Target): Promise<void> { delete (target as any).raw; }
}
