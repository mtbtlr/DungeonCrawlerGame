export interface Rng {
  /** Returns a float in [0, 1). */
  next(): number;
  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Rolls count dice with given sides and returns individual rolls + total. */
  rollDice(count: number, sides: number, flat?: number): { rolls: number[]; total: number };
}

export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0 || 1;
  const next = (): number => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min: number, max: number): number {
      return min + Math.floor(next() * (max - min + 1));
    },
    rollDice(count: number, sides: number, flat = 0): { rolls: number[]; total: number } {
      const rolls: number[] = [];
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const r = 1 + Math.floor(next() * sides);
        rolls.push(r);
        sum += r;
      }
      return { rolls, total: sum + flat };
    },
  };
}

export const defaultRng: Rng = {
  next: () => Math.random(),
  int(min: number, max: number): number {
    return min + Math.floor(Math.random() * (max - min + 1));
  },
  rollDice(count: number, sides: number, flat = 0): { rolls: number[]; total: number } {
    const rolls: number[] = [];
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const r = 1 + Math.floor(Math.random() * sides);
      rolls.push(r);
      sum += r;
    }
    return { rolls, total: sum + flat };
  },
};
