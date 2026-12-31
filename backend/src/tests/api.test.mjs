import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

async function request(path, token, body, method = "POST") {
  const response = await fetch(`http://localhost:${process.env.PORT || 5000}/api/` + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

async function signup() {
  const result = await request("auth/signup", "", {
    name: "Test", email: randomUUID() + "@example.com", password: "Test@123456",
  });
  assert.equal(result.status, 201);
  return { token: result.data.accessToken, id: result.data.user.id };
}

let a, b, groupId, inviteCode, expense;
before(async () => {
  [a,b] = await Promise.all([signup(), signup()]);
  const { data } = await request("groups", a.token, { name: "Test" });
  groupId = data.group._id;
  inviteCode = data.group.inviteCode;
  assert.equal((await request("groups/join", b.token, { inviteCode })).status, 200);
  expense = { groupId, title: "Tea", amount: 1, paidBy: [{ user: a.id, amount: 1 }],
    splitType: "EQUAL", splits: [{ user: b.id }] };
});

test("#6-8 API stores matching percentage, exact and multi-payer amounts", async () => {
  const paidBy = [{ user: a.id, amount: 0.1 }, { user: b.id, amount: 0.19 }];
  for (const splitType of ["PERCENTAGE", "EXACT"]) {
    const splits = splitType === "EXACT"
      ? [{ user: a.id, amount: 0.15 }, { user: b.id, amount: 0.14 }]
      : [{ user: a.id, percentage: 50 }, { user: b.id, percentage: 50 }];
    const result = await request("expenses", a.token, {
      ...expense, amount: 0.29, paidBy, splitType, splits,
    });
    assert.equal(result.status, 201);
    assert.deepEqual(result.data.expense.splits.map(s => s.amount), [0.15, 0.14]);
    assert.deepEqual(result.data.expense.paidBy.map(p => p.amount), [0.1, 0.19]);
  }
});
