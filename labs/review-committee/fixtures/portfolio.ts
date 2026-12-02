// Portfolio helpers: lots and gains, price history, a small cache, and a
// fetch that retries.

export interface Lot {
  qty: number;
  price: number;
  boughtAt: number;
}

export interface PricePoint {
  t: number;
  price: number;
}

export interface Portfolio {
  name: string;
  positions: { symbol: string; lots: Lot[] }[];
}

// Sells `qty` whole shares from the oldest lots first and returns the
// realized gain. Lots that are fully sold are removed from `lots`. If there
// are not enough shares, nothing is sold.
export function sellFifo(lots: Lot[], qty: number, price: number): number {
  let remaining = qty;
  let gain = 0;
  for (const lot of lots) {
    if (remaining <= 0) break;
    const used = Math.min(lot.qty, remaining);
    gain += used * (price - lot.price);
    lot.qty -= used;
    remaining -= used;
  }
  if (remaining > 0) throw new Error("not enough shares");
  lots = lots.filter((lot) => lot.qty > 0);
  return gain;
}

// Removes every lot with nothing left in it, in place.
export function dropEmptyLots(lots: Lot[]): void {
  for (let i = lots.length - 1; i >= 0; i--) {
    if (lots[i].qty === 0) lots.splice(i, 1);
  }
}

// Returns a copy of the portfolio with one more position. The portfolio
// passed in is left unchanged.
export function withPosition(portfolio: Portfolio, symbol: string, lots: Lot[]): Portfolio {
  const next = { ...portfolio };
  next.positions.push({ symbol, lots });
  return next;
}

// Checks that target weights are usable: none negative, and adding up to 1.
export function checkWeights(weights: number[]): void {
  let sum = 0;
  for (const w of weights) {
    if (w < 0) throw new Error("negative weight");
    sum += w;
  }
  if (sum !== 1) throw new Error("weights must add up to 1");
}

// Middle value of a non-empty list of prices. Does not change the list.
export function median(prices: number[]): number {
  const sorted = [...prices].sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Latest known price at or before time `t`, or undefined if there is none.
// `points` is sorted by time, oldest first.
export function priceAt(points: PricePoint[], t: number): number | undefined {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return points[lo]?.price;
}

// Keeps the `max` most recently used prices. Reading a price counts as
// using it.
export class PriceCache {
  private readonly entries = new Map<string, number>();
  private readonly max: number;

  constructor(max: number) {
    this.max = max;
  }

  get(symbol: string): number | undefined {
    return this.entries.get(symbol);
  }

  set(symbol: string, price: number): void {
    this.entries.delete(symbol);
    if (this.entries.size >= this.max) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(symbol, price);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Calls `fetchPrice`, trying again after a failure: up to `retries` more
// times, waiting twice as long before each new try.
export async function fetchWithRetry(
  fetchPrice: () => Promise<number>,
  retries = 3,
  baseMs = 100,
): Promise<number> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchPrice();
    } catch (error) {
      lastError = error;
      if (attempt < retries) sleep(baseMs * 2 ** attempt);
    }
  }
  throw lastError;
}
