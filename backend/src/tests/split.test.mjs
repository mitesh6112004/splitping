import test from "node:test";
import assert from "node:assert/strict";
import * as engine from "../utils/splitEngine.ts";

test("#6 largest remainder and stable ties", () => {
  const split = (total, percentages) => engine.calculatePercentageSplits(total,
    percentages.map((percentage, i) => ({ user: String(i), percentage })))?.map(s => s.amount);
  assert.deepEqual(split(0.01, [50, 50]), [0.01, 0]);
  assert.deepEqual(split(1, [33.33, 33.33, 33.34]), [0.33, 0.33, 0.34]);
  assert.deepEqual(split(0.02, [25,25,25,25]), [0.01,0.01,0,0]);
  for (const p of [NaN, Infinity, "50", 49.999, -1]) assert.equal(split(1,[50,p]), undefined);
});

test("#7 exact shares require valid paise and the exact total", () => {
  const match = (...values) => engine.amountsMatch(0.3, values.map(amount => ({ amount })));
  assert.ok(match(0.1, 0.2));
  assert.ok(match(0.29, 0.01));
  assert.equal(match(0.105, 0.195), false);
  assert.equal(match(0.29), false);
  assert.equal(engine.isMoney(1.001), false);
});

test("#8 reject invalid payer amounts even if rounded sum matches", () => {
  const paid = (...values) => engine.amountsMatch(1, values.map(amount => ({ amount })));
  assert.ok(paid(0.1, 0.2, 0.7));
  for (const value of [0, -1, Infinity, NaN, "1", null, 1.001, 0.99, 1.01]) {
    assert.equal(paid(value), false);
  }
  assert.equal(paid(0, 1), false);
  assert.equal(paid(0.505, 0.495), false);
});

test("#9 include one paisa initially and after partial matching", () => {
  const expenses = [{
    paidBy: [{ userId: "a", amount: 0.3 }, { userId: "b", amount: 0.01 }],
    splits: [{ userId: "c", amount: 0.29 }, { userId: "d", amount: 0.02 }],
  }];
  const transfers = engine.simplifyDebts(engine.calculateNetBalances(expenses, []));
  assert.deepEqual(transfers.map(t => t.amount), [0.29, 0.01, 0.01]);
  const confirmed = transfers.map(t => ({ ...t, status: "CONFIRMED" }));
  assert.deepEqual(engine.calculateNetBalances(expenses, confirmed), {a:0,b:0,c:0,d:0});
});

test("reciprocal payments cancel, confirmed partial and final payments reduce only outstanding debt", () => {
  const splits = engine.calculateEqualSplits(9000, ["Aman", "Rahul", "Mitesh"]);
  const expenses = ["Aman", "Rahul"].map(userId => ({ paidBy: [{ userId, amount: 9000 }], splits }));
  const net = engine.calculateNetBalances(expenses, []);
  assert.deepEqual(net, { Aman: 3000, Rahul: 3000, Mitesh: -6000 });
  const payments = engine.simplifyDebts(net);
  assert.deepEqual(payments, [
    { from: "Mitesh", to: "Aman", amount: 3000 },
    { from: "Mitesh", to: "Rahul", amount: 3000 },
  ]);
  const partial = { ...payments[0], amount: 2999.99, status: "CONFIRMED" };
  assert.deepEqual(engine.calculateNetBalances(expenses, [partial, { ...payments[1], status: "PENDING" }]),
    { Aman: 0.01, Rahul: 3000, Mitesh: -3000.01 });
  const settled = engine.calculateNetBalances(expenses, payments.map(p => ({ ...p, status: "CONFIRMED" })));
  assert.deepEqual(engine.simplifyDebts(settled), []);
});

test("exact matches reduce transfers for multiple creditors and debtors without mutating input", () => {
  const net = Object.freeze({ a: 700, b: 300, c: -400, d: -300, e: -300 });
  const payments = engine.simplifyDebts(net);
  assert.equal(payments.length, 3);
  const remaining = { ...net };
  for (const payment of payments) {
    remaining[payment.from] += payment.amount;
    remaining[payment.to] -= payment.amount;
  }
  assert.ok(Object.values(remaining).every(n => n === 0));
  assert.throws(() => engine.calculateNetBalances([{ paidBy: [{ userId: "a", amount: 0.01 }], splits: [] }], []), /sum to zero/);
});
