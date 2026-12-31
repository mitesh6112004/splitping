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

test("#10 partial payment, concurrent creation and confirmation, stale debt", async () => {
  const created = await request("expenses", a.token, expense);
  assert.equal(created.status, 201);
  const pay = amount => request("settlements", b.token, { groupId, toUser: a.id, amount });
  const confirm = (id, status = "CONFIRMED") =>
    request("settlements/" + id + "/confirm", a.token, { status }, "PATCH");
  for (const amount of [0, -1, "1", 0.001, 1.01]) assert.equal((await pay(amount)).status, 400);
  const results = await Promise.all([pay(0.6), pay(0.6)]);
  assert.deepEqual(results.map(r => r.status).sort(), [201,409]);
  const id = results.find(r => r.status === 201).data.settlement._id;
  assert.equal((await pay(0.1)).status, 409);
  const confirmations = await Promise.all([confirm(id), confirm(id)]);
  assert.deepEqual(confirmations.map(r => r.status).sort(), [200,409]);
  assert.equal((await pay(0.41)).status, 400);
  const rest = await pay(0.4);
  assert.equal(rest.status, 201);
  await request("expenses/" + created.data.expense._id, a.token, undefined, "DELETE");
  assert.equal((await confirm(rest.data.settlement._id)).status, 400);
  assert.equal((await confirm(rest.data.settlement._id, "REJECTED")).status, 200);
});

test("#11 concurrent joins add exactly one member", async () => {
  const c = await signup();
  const join = () => request("groups/join", c.token, { inviteCode });
  const results = await Promise.all([join(), join(), join()]);
  assert.deepEqual(results.map(r => r.status).sort(), [200,409,409]);
  const { data } = await request("groups/" + groupId, c.token, undefined, "GET");
  assert.equal(data.group.members.filter(m => m._id === c.id).length, 1);
});

test("#12 invalid bodies, IDs, arrays, enums and types return 400", async () => {
  for (const body of [undefined, [], {}, { name: " " }, { name: 1 }]) {
    assert.equal((await request("groups", a.token, body)).status, 400);
  }
  for (const path of ["groups/x", "expenses/group/x", "settlements/group/x/balances",
    "settlements/group/x"]) {
    assert.equal((await request(path, a.token, undefined, "GET")).status, 400);
  }
  assert.equal((await request("expenses/x", a.token, undefined, "DELETE")).status, 400);
  assert.equal((await request("auth/login", "", {email: [], password: 1})).status, 400);
  assert.equal((await request("auth/signup", "", {name:"x", email:"bad", password:"x"})).status, 400);
  assert.equal((await request("groups/join", a.token, {inviteCode: []})).status, 400);
  assert.equal((await request("settlements", a.token, {groupId, toUser: {}, amount:1})).status, 400);
  for (const [id, status] of [["bad","CONFIRMED"], [groupId,"PENDING"]]) {
    assert.equal((await request("settlements/" + id + "/confirm", a.token, {status}, "PATCH")).status, 400);
  }
  for (const patch of [
    {groupId: "bad"}, {title: " "}, {amount: 1.001}, {amount: "1"}, {splitType: "OTHER"},
    {paidBy: [null]}, {splits: []}, {splits: [null]}, {paidBy: {}}, {splits: [{user:[a.id]}]},
    {paidBy: [{user:a.id,amount:0.505},{user:b.id,amount:0.495}]},
    {splitType:"EXACT",splits:[{user:a.id,amount:0.495},{user:b.id,amount:0.505}]},
    {splitType:"PERCENTAGE", splits:[{user:b.id,percentage:"100"}]},
  ]) assert.equal((await request("expenses", a.token, {...expense,...patch})).status, 400);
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
