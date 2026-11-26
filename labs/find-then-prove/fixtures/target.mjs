// The code under review. Two of these three functions have a bug.

/** Average fill price, weighted by quantity. */
export function averagePrice(fills) {
  const total = fills.reduce((sum, fill) => sum + fill.price, 0);
  return total / fills.length;
}

/** Largest peak-to-trough fall, as a fraction of the peak. */
export function maxDrawdown(prices) {
  let peak = prices[0];
  let worst = 0;
  for (const price of prices) {
    peak = Math.max(peak, price);
    worst = Math.max(worst, (peak - price) / peak);
  }
  return worst;
}

/** Shares to buy so that hitting the stop loses `riskPct` of equity. */
export function positionSize(equity, riskPct, stopDistance) {
  return Math.floor((equity * riskPct) / stopDistance);
}
