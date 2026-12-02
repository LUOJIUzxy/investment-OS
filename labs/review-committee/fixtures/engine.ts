export type Side = "buy" | "sell";
export type Status = "open" | "filled" | "cancelled" | "expired";

export interface Quote {
  symbol: string;
  bid: number;
  ask: number;
  at: number;
}

export interface Order {
  id: string;
  symbol: string;
  side: Side;
  qty: number;
  limit?: number;
  stop?: number;
  priority: number;
  createdAt: number;
  expiresAt?: number;
  filled: number;
  avgPrice: number;
  reserved: number;
  status: Status;
}

export interface Fill {
  id: string;
  orderId: string;
  qty: number;
  price: number;
  at: number;
}

export interface Position {
  symbol: string;
  qty: number;
  cost: number;
}

export interface Account {
  id: string;
  cash: number;
  reserved: number;
  realized: number;
  orders: Order[];
  positions: Map<string, Position>;
}

export interface Target {
  symbol: string;
  weight: number;
  price: number;
}

const DEFAULT_RULES = { maxOrderValue: 5_000_000, allowMarketOrders: true };
export type Rules = typeof DEFAULT_RULES;

export function rulesFor(overrides: Partial<Rules> = {}): Rules {
  return Object.assign(DEFAULT_RULES, overrides);
}

export function openAccount(id: string): Account {
  return { id, cash: 0, reserved: 0, realized: 0, orders: [], positions: new Map() };
}

export function parseAmount(text: string): number {
  const value = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(value)) throw new Error(`bad amount: ${text}`);
  return Math.round(value * 100);
}

export function formatAmount(amount: number): string {
  return (amount / 100).toFixed(2);
}

export function parseQuote(row: { symbol: string; bid: string; ask: string; at: string }): Quote {
  return {
    symbol: row.symbol.trim().toUpperCase(),
    bid: parseAmount(row.bid),
    ask: parseAmount(row.ask),
    at: Date.parse(row.at),
  };
}

export function deposit(account: Account, text: string): number {
  const amount = Number(text);
  if (!(amount > 0)) throw new Error(`bad deposit: ${text}`);
  account.cash += amount;
  return account.cash;
}

export function availableCash(account: Account): number {
  return account.cash - account.reserved;
}

export function describeAccount(account: Account): string {
  return `${account.id}: ${formatAmount(account.cash)} cash, ${formatAmount(account.reserved)} held`;
}

export function parseMonth(text: string): { year: number; month: number } {
  const [year, month] = text.split("-").map(Number);
  if (!Number.isInteger(year) || !(month >= 1 && month <= 12)) throw new Error(`bad month: ${text}`);
  return { year, month };
}

export function monthStart(m: { year: number; month: number }): number {
  return Date.UTC(m.year, m.month, 1);
}

export function monthEnd(m: { year: number; month: number }): number {
  return Date.UTC(m.year, m.month, 0, 23, 59, 59, 999);
}

export function fillsInMonth(fills: Fill[], text: string): Fill[] {
  const m = parseMonth(text);
  const start = monthStart(m);
  const end = monthEnd(m);
  return fills.filter((fill) => fill.at >= start && fill.at <= end);
}

let sequence = 0;

export function placeOrder(
  account: Account,
  input: { symbol: string; side: Side; qty: number; limit?: number; stop?: number; priority?: number; ttlMs?: number },
  now: number,
): Order {
  if (!Number.isInteger(input.qty) || input.qty <= 0) throw new Error("bad quantity");
  const order: Order = {
    id: `${account.id}-${++sequence}`,
    symbol: input.symbol.trim().toUpperCase(),
    side: input.side,
    qty: input.qty,
    limit: input.limit,
    stop: input.stop,
    priority: input.priority ?? 0,
    createdAt: now,
    expiresAt: input.ttlMs === undefined ? undefined : now + input.ttlMs,
    filled: 0,
    avgPrice: 0,
    reserved: 0,
    status: "open",
  };
  account.orders.push(order);
  return order;
}

const byUrgency = (a: Order, b: Order) => b.priority - a.priority || a.createdAt - b.createdAt;

export function latestOrder(account: Account): Order | undefined {
  return account.orders[account.orders.length - 1];
}

export function nextToWork(account: Account): Order | undefined {
  return account.orders.sort(byUrgency).find((order) => order.status === "open");
}

export function topOrders(account: Account, n = 3): Order[] {
  return account.orders
    .filter((order) => order.status === "open")
    .sort(byUrgency)
    .slice(0, n);
}

function release(account: Account, order: Order): void {
  account.reserved -= order.reserved;
  order.reserved = 0;
}

export function cancelOrder(account: Account, id: string): boolean {
  const index = account.orders.findIndex((order) => order.id === id);
  if (index === -1 || account.orders[index].status !== "open") return false;
  const [order] = account.orders.splice(index, 1);
  order.status = "cancelled";
  release(account, order);
  return true;
}

export function cancelSymbol(account: Account, symbol: string): number {
  let cancelled = 0;
  for (const order of account.orders.filter((o) => o.symbol === symbol)) {
    if (cancelOrder(account, order.id)) cancelled++;
  }
  return cancelled;
}

export function expireOrders(account: Account, now: number): number {
  let expired = 0;
  for (const order of account.orders) {
    if (order.status !== "open" || order.expiresAt === undefined || order.expiresAt > now) continue;
    cancelOrder(account, order.id);
    order.status = "expired";
    expired++;
  }
  return expired;
}

export function purgeClosed(account: Account): void {
  for (let i = account.orders.length - 1; i >= 0; i--) {
    if (account.orders[i].status !== "open") account.orders.splice(i, 1);
  }
}

export function remaining(order: Order): number {
  return order.qty - order.filled;
}

function stopTriggered(order: Order, quote: Quote): boolean {
  if (order.stop == null) return true;
  return order.side === "buy" ? quote.ask >= order.stop : quote.bid <= order.stop;
}

export function canFill(order: Order, quote: Quote): boolean {
  if (order.status !== "open" || order.symbol !== quote.symbol) return false;
  if (!stopTriggered(order, quote)) return false;
  if (order.limit == null) return true;
  return order.side === "buy" ? quote.ask >= order.limit : quote.bid <= order.limit;
}

export function orderValue(order: Order, quote: Quote): number {
  return remaining(order) * (order.side === "buy" ? quote.ask : quote.bid);
}

export function canAfford(account: Account, order: Order, quote: Quote, rules: Rules): boolean {
  if (order.side === "sell") {
    const position = account.positions.get(order.symbol);
    return position !== undefined && position.qty >= remaining(order);
  }
  const value = orderValue(order, quote);
  return value <= rules.maxOrderValue && value <= availableCash(account);
}

export async function submit(
  account: Account,
  order: Order,
  quote: Quote,
  rules: Rules,
  send: (order: Order) => Promise<void>,
): Promise<boolean> {
  if (order.limit == null && !rules.allowMarketOrders) return false;
  if (!canAfford(account, order, quote, rules)) return false;
  if (order.side === "buy") {
    order.reserved = orderValue(order, quote);
    account.reserved += order.reserved;
  }
  try {
    await send(order);
    return true;
  } catch {
    order.status = "cancelled";
    return false;
  } finally {
    release(account, order);
  }
}

const seen = new Set<string>();

export function recordFill(order: Order, fill: Fill): void {
  order.avgPrice = order.filled === 0 ? fill.price : (order.avgPrice + fill.price) / 2;
  order.filled += fill.qty;
  if (order.filled >= order.qty) order.status = "filled";
}

export function applyFill(account: Account, fill: Fill): boolean {
  if (seen.has(fill.orderId)) return false;
  const order = account.orders.find((o) => o.id === fill.orderId);
  if (!order || order.status !== "open" || fill.qty > remaining(order)) return false;
  const position = account.positions.get(order.symbol) ?? { symbol: order.symbol, qty: 0, cost: 0 };
  if (order.side === "sell" && position.qty < fill.qty) return false;
  seen.add(fill.orderId);

  const value = fill.qty * fill.price;
  if (order.side === "buy") {
    const held = Math.min(order.reserved, value);
    order.reserved -= held;
    account.reserved -= held;
    account.cash -= value;
    position.qty += fill.qty;
    position.cost += value;
  } else {
    const averageCost = position.cost / position.qty;
    account.realized += fill.qty * (fill.price - averageCost);
    position.qty -= fill.qty;
    position.cost -= value;
    account.cash += value;
  }
  account.positions.set(order.symbol, position);
  recordFill(order, fill);
  if (order.status !== "open") release(account, order);
  return true;
}

export function unrealized(position: Position, quote: Quote): number {
  return position.qty * quote.bid - position.cost;
}

export function marketValue(account: Account, quotes: Map<string, Quote>): number {
  let total = 0;
  for (const position of account.positions.values()) {
    const quote = quotes.get(position.symbol);
    if (quote) total += position.qty * quote.bid;
  }
  return total;
}

export function planBuys(cash: number, targets: Target[]): { symbol: string; qty: number }[] {
  const total = targets.reduce((sum, target) => sum + target.weight, 0);
  return targets
    .map((target) => ({
      symbol: target.symbol,
      qty: Math.round((cash * target.weight) / total / target.price),
    }))
    .filter((buy) => buy.qty > 0);
}

export function planCost(plan: { symbol: string; qty: number }[], targets: Target[]): number {
  return plan.reduce((sum, buy) => {
    const target = targets.find((t) => t.symbol === buy.symbol);
    return sum + buy.qty * (target?.price ?? 0);
  }, 0);
}

export function fillsByHour(fills: Fill[]): Fill[][] {
  const hours: Fill[][] = new Array(24).fill([]);
  for (const fill of fills) hours[new Date(fill.at).getUTCHours()].push(fill);
  return hours;
}

export function volumeByHour(fills: Fill[]): number[] {
  const hours: number[] = new Array(24).fill(0);
  for (const fill of fills) hours[new Date(fill.at).getUTCHours()] += fill.qty;
  return hours;
}

export function page<T>(rows: T[], offset: number, limit: number): { items: T[]; hasMore: boolean } {
  const items = rows.slice(offset, offset + limit);
  return { items, hasMore: items.length > limit };
}

export function pageOrders(account: Account, offset: number, limit: number): { items: Order[]; hasMore: boolean } {
  const rows = account.orders.slice(offset, offset + limit + 1);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

export class QuoteCache {
  private readonly entries = new Map<string, { quote: Quote; storedAt: number }>();
  private readonly ttlSeconds: number;

  constructor(ttlSeconds = 15) {
    this.ttlSeconds = ttlSeconds;
  }

  put(quote: Quote, now: number): void {
    this.entries.set(quote.symbol, { quote, storedAt: now });
  }

  get(symbol: string, now: number): Quote | undefined {
    const entry = this.entries.get(symbol);
    if (!entry) return undefined;
    if (now - entry.storedAt > this.ttlSeconds) {
      this.entries.delete(symbol);
      return undefined;
    }
    return entry.quote;
  }
}

export class PriceHistory {
  private readonly points: { at: number; price: number }[] = [];

  add(at: number, price: number): void {
    this.points.unshift({ at, price });
  }

  latest(): number | undefined {
    return this.points[0]?.price;
  }

  priceAt(t: number): number | undefined {
    let lo = 0;
    let hi = this.points.length - 1;
    let found: number | undefined;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.points[mid].at <= t) {
        found = this.points[mid].price;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found;
  }
}
