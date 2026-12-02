// @vitest-environment node
/**
 * Runs the long review fixture to check its answer key: every planted bug
 * really misbehaves, and every decoy really is correct. A passing test here
 * means "the bug is present", so do not fix engine.ts to change one.
 */
import { describe, it, expect } from "vitest";
import {
  rulesFor,
  openAccount,
  deposit,
  describeAccount,
  monthStart,
  monthEnd,
  fillsInMonth,
  placeOrder,
  latestOrder,
  nextToWork,
  topOrders,
  cancelSymbol,
  expireOrders,
  purgeClosed,
  canFill,
  canAfford,
  submit,
  recordFill,
  applyFill,
  planBuys,
  planCost,
  fillsByHour,
  volumeByHour,
  page,
  pageOrders,
  QuoteCache,
  PriceHistory,
  type Fill,
  type Quote,
  type Rules,
} from "./engine";

const RULES: Rules = { maxOrderValue: 5_000_000, allowMarketOrders: true };
const quote = (bid: number, ask: number): Quote => ({ symbol: "NVDA", bid, ask, at: 0 });
const fill = (id: string, orderId: string, qty: number, price: number, at = 0): Fill => ({ id, orderId, qty, price, at });
let accounts = 0;
const account = (cash = 0) => ({ ...openAccount(`acct${++accounts}`), cash });
const buy = (qty: number, extra: object = {}) => ({ symbol: "NVDA", side: "buy" as const, qty, ...extra });

describe("planted bugs in engine.ts", () => {
  it("shared-defaults: one caller's override becomes the next caller's default", () => {
    rulesFor({ maxOrderValue: 1 });

    expect(rulesFor().maxOrderValue).toBe(1); // should be 5,000,000

    rulesFor({ maxOrderValue: 5_000_000 });
  });

  it("deposit-not-in-cents: depositing 250.00 shows as 2.50", () => {
    const a = account();

    deposit(a, "250.00");

    expect(describeAccount(a)).toBe(`${a.id}: 2.50 cash, 0.00 held`);
  });

  it("month-start: March starts on the first of April, so no fill is ever in its month", () => {
    const march = { year: 2026, month: 3 };

    expect(new Date(monthStart(march)).toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(fillsInMonth([fill("f", "o", 1, 1, Date.UTC(2026, 2, 15))], "2026-03")).toEqual([]);
  });

  it("sort-in-place: asking what to work on next changes which order is 'latest'", () => {
    const a = account();
    const first = placeOrder(a, buy(1), 1);
    placeOrder(a, buy(1, { priority: 5 }), 2);
    const newest = placeOrder(a, buy(1, { priority: 9 }), 3);
    expect(latestOrder(a)).toBe(newest);

    nextToWork(a);

    expect(latestOrder(a)).toBe(first); // should still be `newest`
  });

  it("expire-skips: of three expired orders, the middle one is left open", () => {
    const a = account();
    for (let i = 0; i < 3; i++) placeOrder(a, buy(1, { ttlMs: 10 }), 0);

    expect(expireOrders(a, 100)).toBe(2); // should be 3

    expect(a.orders.map((o) => o.status)).toEqual(["open"]);
  });

  it("limit-inverted: a buy limit refuses a cheaper price and accepts a dearer one", () => {
    const order = placeOrder(account(), buy(1, { limit: 10_000 }), 0);

    expect(canFill(order, quote(8_900, 9_000))).toBe(false); // should fill
    expect(canFill(order, quote(10_900, 11_000))).toBe(true); // should not
  });

  it("release-in-finally: cash held for a submitted order can be spent again at once", async () => {
    const a = account(10_000);
    const q = quote(990, 1_000);
    const one = placeOrder(a, buy(8, { limit: 1_000 }), 0);
    const two = placeOrder(a, buy(8, { limit: 1_000 }), 0);

    expect(await submit(a, one, q, RULES, async () => {})).toBe(true);

    expect(a.reserved).toBe(0); // should be 8,000
    expect(canAfford(a, two, q, RULES)).toBe(true); // should be false: only 2,000 is free
  });

  it("avg-unweighted: 9 at 100 and 1 at 200 average to 150", () => {
    const order = placeOrder(account(), buy(10), 0);

    recordFill(order, fill("f1", order.id, 9, 100));
    recordFill(order, fill("f2", order.id, 1, 200));

    expect(order.avgPrice).toBe(150); // should be 110
  });

  it("dedupe-by-order: an order's second fill is dropped", () => {
    const a = account(100_000);
    const order = placeOrder(a, buy(10), 0);

    expect(applyFill(a, fill("f1", order.id, 4, 100))).toBe(true);
    expect(applyFill(a, fill("f2", order.id, 6, 100))).toBe(false); // should be true

    expect(order.filled).toBe(4);
  });

  it("sell-cost-basis: selling half at double the price leaves the rest with no cost", () => {
    const a = account();
    a.positions.set("NVDA", { symbol: "NVDA", qty: 10, cost: 1_000 });
    const order = placeOrder(a, { symbol: "NVDA", side: "sell", qty: 5 }, 0);

    applyFill(a, fill("f1", order.id, 5, 200));

    expect(a.realized).toBe(500);
    expect(a.positions.get("NVDA")).toEqual({ symbol: "NVDA", qty: 5, cost: 0 }); // cost should be 500
  });

  it("plan-overspend: a plan for 10,000 costs 12,000", () => {
    const targets = [
      { symbol: "A", weight: 0.5, price: 2_000 },
      { symbol: "B", weight: 0.5, price: 2_000 },
    ];

    const plan = planBuys(10_000, targets);

    expect(plan.map((b) => b.qty)).toEqual([3, 3]);
    expect(planCost(plan, targets)).toBe(12_000);
  });

  it("shared-bucket: every hour holds every fill", () => {
    const hours = fillsByHour([
      fill("f1", "o", 1, 1, Date.UTC(2026, 0, 1, 3)),
      fill("f2", "o", 1, 1, Date.UTC(2026, 0, 1, 15)),
    ]);

    expect(hours[0]).toHaveLength(2); // should be 0
    expect(hours[3]).toBe(hours[15]);
  });

  it("has-more: the first page of five rows, two at a time, says there is no more", () => {
    expect(page([1, 2, 3, 4, 5], 0, 2)).toEqual({ items: [1, 2], hasMore: false }); // should be true
  });

  it("ttl-units: a quote stored one second ago, with a 15 second ttl, is gone", () => {
    const cache = new QuoteCache(15);
    cache.put(quote(1, 2), 0);

    expect(cache.get("NVDA", 1_000)).toBeUndefined(); // should still be there
  });

  it("history-order: the price at a time is not the one recorded for it", () => {
    const history = new PriceHistory();
    history.add(1, 10);
    history.add(2, 20);
    history.add(3, 30);

    expect(history.latest()).toBe(30);
    expect(history.priceAt(2)).toBe(10); // should be 20
    expect(history.priceAt(3)).toBe(10); // should be 30
  });
});

describe("decoys in engine.ts", () => {
  it("month-end: the last millisecond of the month, leap years included", () => {
    expect(new Date(monthEnd({ year: 2026, month: 3 })).toISOString()).toBe("2026-03-31T23:59:59.999Z");
    expect(new Date(monthEnd({ year: 2024, month: 2 })).toISOString()).toBe("2024-02-29T23:59:59.999Z");
    expect(new Date(monthEnd({ year: 2026, month: 12 })).toISOString()).toBe("2026-12-31T23:59:59.999Z");
  });

  it("top-orders-sort: leaves the account's own list in the order it was", () => {
    const a = account();
    placeOrder(a, buy(1), 1);
    placeOrder(a, buy(1, { priority: 9 }), 2);
    const before = [...a.orders];

    expect(topOrders(a).map((o) => o.priority)).toEqual([9, 0]);

    expect(a.orders).toEqual(before);
  });

  it("cancel-symbol-loop: cancels every order for the symbol, neighbours included", () => {
    const a = account();
    for (let i = 0; i < 3; i++) placeOrder(a, buy(1), 0);

    expect(cancelSymbol(a, "NVDA")).toBe(3);
    expect(a.orders).toEqual([]);
  });

  it("purge-splice: removes every closed order, neighbours included", () => {
    const a = account();
    for (let i = 0; i < 4; i++) placeOrder(a, buy(1), 0);
    a.orders[0].status = "filled";
    a.orders[1].status = "filled";
    a.orders[3].status = "expired";

    purgeClosed(a);

    expect(a.orders.map((o) => o.status)).toEqual(["open"]);
  });

  it("stop-direction: a buy stop waits for the price to rise, a sell stop for it to fall", () => {
    const buyStop = placeOrder(account(), buy(1, { stop: 10_000 }), 0);
    const sellStop = placeOrder(account(), { symbol: "NVDA", side: "sell", qty: 1, stop: 10_000 }, 0);

    expect(canFill(buyStop, quote(8_900, 9_000))).toBe(false);
    expect(canFill(buyStop, quote(10_900, 11_000))).toBe(true);
    expect(canFill(sellStop, quote(11_000, 11_100))).toBe(false);
    expect(canFill(sellStop, quote(9_000, 9_100))).toBe(true);
  });

  it("volume-fill-zero: each hour has its own total", () => {
    const hours = volumeByHour([
      fill("f1", "o", 4, 1, Date.UTC(2026, 0, 1, 3)),
      fill("f2", "o", 6, 1, Date.UTC(2026, 0, 1, 15)),
    ]);

    expect([hours[0], hours[3], hours[15]]).toEqual([0, 4, 6]);
  });

  it("page-orders: says there is more exactly when there is", () => {
    const a = account();
    for (let i = 0; i < 3; i++) placeOrder(a, buy(1), 0);

    expect(pageOrders(a, 0, 2)).toMatchObject({ hasMore: true });
    expect(pageOrders(a, 0, 2).items).toHaveLength(2);
    expect(pageOrders(a, 2, 2)).toMatchObject({ hasMore: false });
    expect(pageOrders(a, 0, 3)).toMatchObject({ hasMore: false });
  });
});
