export type Rng = {
  next(): number
  range(min: number, max: number): number
  int(min: number, max: number): number
  chance(probability: number): boolean
  gaussian(mean: number, standardDeviation: number): number
  reseed(seed: number): void
}

export function createRng(initialSeed: number): Rng {
  let state = initialSeed >>> 0

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }

  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => Math.floor(min + (max - min + 1) * next()),
    chance: (probability) => next() < probability,
    gaussian: (mean, standardDeviation) => {
      const u = Math.max(Number.EPSILON, next())
      const v = next()
      return mean + standardDeviation * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    },
    reseed: (seed) => { state = seed >>> 0 },
  }
}
