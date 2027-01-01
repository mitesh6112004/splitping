import { test, before } from "node:test";
import assert from "node:assert/strict";
import { io } from "socket.io-client";
import { once } from "node:events";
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

async function createForEdit(overrides = {}) {
  const result = await request("expenses", a.token, { ...expense, ...overrides });
  assert.equal(result.status, 201);
  return result.data.expense;
}

function edit(id, body, token = a.token) {
  return request("expenses/" + id, token, body, "PATCH");
}

function financials(amount) {
  return {
    amount, paidBy: [{ user: a.id, amount }], splitType: "EQUAL",
    splits: [{ user: a.id }, { user: b.id }],
  };
}

test("PATCH changes payers and exact shares while preserving expense identity", async () => {
  const original = await createForEdit();
  const result = await edit(original._id, {
    title: " Dinner ", amount: 10, splitType: "EXACT",
    paidBy: [{ user: b.id, amount: 7 }, { user: a.id, amount: 3 }],
    splits: [{ user: a.id, amount: 4 }, { user: b.id, amount: 6 }],
  });
  assert.equal(result.status, 200);
  const updated = result.data.expense;
  for (const field of ["_id", "group", "createdBy", "createdAt", "date"]) {
    assert.equal(updated[field], original[field]);
  }
  assert.equal(updated.title, "Dinner");
  assert.equal(updated.totalAmount, 10);
  assert.equal(updated.splitType, "EXACT");
  assert.deepEqual(updated.paidBy.map(p => [p.user._id, p.amount]), [[b.id,7],[a.id,3]]);
  assert.deepEqual(updated.splits.map(s => s.amount), [4,6]);
});

test("PATCH recalculates equal and percentage shares and preserves them on title edit", async () => {
  const { _id } = await createForEdit();
  const equal = await edit(_id, financials(1.01));
  assert.equal(equal.status, 200);
  assert.deepEqual(equal.data.expense.splits.map(s => s.amount), [0.51,0.5]);
  const percentage = await edit(_id, {
    ...financials(0.01), splitType: "PERCENTAGE",
    splits: [{ user: a.id, percentage: 30 }, { user: b.id, percentage: 70 }],
  });
  assert.equal(percentage.status, 200);
  assert.deepEqual(percentage.data.expense.splits.map(s => s.amount), [0,0.01]);
  const renamed = await edit(_id, { title: "Coffee" });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.expense.title, "Coffee");
  for (const key of ["totalAmount", "paidBy", "splits", "splitType"]) {
    assert.deepEqual(renamed.data.expense[key], percentage.data.expense[key]);
  }
});

test("PATCH requires JWT, membership, creator and an existing expense", async () => {
  const { _id } = await createForEdit();
  const body = { title: "Lunch" };
  const outsider = await signup();
  assert.equal((await edit(_id, body, "")).status, 401);
  assert.equal((await edit(_id, body, outsider.token)).status, 403);
  assert.equal((await edit(_id, body, b.token)).status, 403);
  assert.equal((await edit("bad", body)).status, 400);
  assert.equal((await edit("000000000000000000000000", body)).status, 404);
});

test("PATCH rejects incomplete or invalid changes without saving anything", async () => {
  const original = await createForEdit();
  const base = financials(1);
  for (const body of [
    undefined, [], {}, { title: " " }, { title: "Lunch", groupId }, { createdBy: b.id },
    { amount: 2 }, { splits: [] }, { splitType: "EXACT" },
    ...[0, -1, 0.001, "1", null].map(amount => ({ ...base, amount })),
    { ...base, paidBy: [{ user: a.id, amount: 0.99 }] },
    { ...base, paidBy: [{ user: groupId, amount: 1 }] },
    { ...base, splits: [null] }, { ...base, splits: [{ user: groupId }] },
    { ...base, splits: [{ user: a.id }, { user: a.id }] },
    { ...base, splitType: "OTHER" },
    { ...base, splitType: "EXACT", splits: [{ user: b.id, amount: 0.9 }] },
    { ...base, splitType: "PERCENTAGE", splits: [{ user: b.id, amount: 1 }] },
    { ...base, splitType: "PERCENTAGE", splits: [{ user: b.id, percentage: 99 }] },
  ]) assert.equal((await edit(original._id, body)).status, 400);
  const list = await request("expenses/group/" + groupId, a.token, undefined, "GET");
  const saved = list.data.expenses.find(e => e._id === original._id);
  assert.equal(saved.updatedAt, original.updatedAt);
});

test("PATCH updates balances, keeps confirmed payments and rechecks pending ones", async () => {
  const { data: { group } } = await request("groups", a.token, { name: "Balances" });
  await request("groups/join", b.token, { inviteCode: group.inviteCode });
  const { _id } = await createForEdit({ groupId: group._id });
  const pay = amount => request("settlements", b.token, { groupId: group._id, toUser: a.id, amount });
  const confirm = id => request("settlements/" + id + "/confirm", a.token, { status: "CONFIRMED" }, "PATCH");
  const first = await pay(0.2);
  assert.equal((await confirm(first.data.settlement._id)).status, 200);
  const pending = await pay(0.8);
  assert.equal(pending.status, 201);
  assert.equal((await edit(_id, financials(1))).status, 200);
  const path = "settlements/group/" + group._id;
  const balances = await request(path + "/balances", a.token, undefined, "GET");
  assert.deepEqual(balances.data.netBalances, { [a.id]: 0.3, [b.id]: -0.3 });
  assert.equal((await confirm(pending.data.settlement._id)).status, 400);
  const history = await request(path, a.token, undefined, "GET");
  assert.deepEqual(history.data.settlements.map(s => s.status).sort(), ["CONFIRMED", "PENDING"]);
});

test("PATCH sends expense:updated only to the authorized group room", async t => {
  const { _id } = await createForEdit();
  const outsider = await signup();
  const connect = token => io("http://localhost:" + (process.env.PORT || 5000), {
    auth: { token }, reconnection: false,
  });
  const member = connect(b.token);
  const other = connect(outsider.token);
  t.after(() => { member.disconnect(); other.disconnect(); });
  assert.equal((await member.timeout(5000).emitWithAck("join_group", groupId)).success, true);
  assert.equal((await other.timeout(5000).emitWithAck("join_group", groupId)).success, false);
  let leaked = false;
  other.on("expense:updated", () => { leaked = true; });
  const event = once(member, "expense:updated", { signal: AbortSignal.timeout(5000) });
  const response = await edit(_id, { title: "Dinner" });
  assert.equal(response.status, 200);
  const [payload] = await event;
  assert.deepEqual(payload.expense, response.data.expense);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(leaked, false);
});

test("only the creator can delete and members receive expense:deleted", async t => {
  const { _id } = await createForEdit();
  const socket = io("http://localhost:" + (process.env.PORT || 5000), { auth: { token: b.token } });
  t.after(() => socket.disconnect());
  assert.ok((await socket.timeout(5000).emitWithAck("join_group", groupId)).success);
  const remove = token => request("expenses/" + _id, token, undefined, "DELETE");
  assert.equal((await remove(b.token)).status, 403);
  const event = once(socket, "expense:deleted", { signal: AbortSignal.timeout(5000) });
  assert.equal((await remove(a.token)).status, 200);
  assert.deepEqual((await event)[0], { expenseId: _id, groupId });
  assert.equal((await remove(a.token)).status, 404);
});

async function sharedGroup(owner, member) {
  const { data } = await request("groups", owner.token, { name: "Shared" });
  const joined = await request("groups/join", member.token, { inviteCode: data.group.inviteCode });
  assert.equal(joined.status, 200);
  return data.group._id;
}

const get = (path, token) => request(path, token, undefined, "GET");

test("personal spending separates paid, share and current net across IST periods", async () => {
  const user = await signup();
  const path = "personal/analytics";
  assert.equal((await get(path, "")).status, 401);
  const empty = await get(path, user.token);
  assert.deepEqual(empty.data.groups, []);
  assert.equal(empty.data.share, 0);
  const id = await sharedGroup(a, user);
  await createForEdit({ groupId: id, amount: 1.01, paidBy: [{ user: a.id, amount: 1.01 }],
    splits: [{ user: user.id }, { user: a.id }] });
  for (const period of ["today", "week", "month", "year", "all"]) {
    const { data } = await get(path + "?period=" + period, user.token);
    assert.equal(data.share, 0.51);
    assert.equal(data.paid, 0);
    assert.equal(data.currentNet, -0.51);
    assert.equal(data.groups.length, 1);
    assert.equal(data.monthly[0].share, 0.51);
  }
  const past = await get(path + "?period=custom&from=2000-01-01&to=2000-01-01", user.token);
  assert.equal(past.data.share, 0);
  assert.equal(past.data.currentNet, -0.51);
  for (const query of ["bad", "custom&from=2025-02-29&to=2026-02-01", "custom&from=2026-01-01&to=2025-01-01"]) {
    assert.equal((await get(path + "?period=" + query, user.token)).status, 400);
  }
});

test("zero dashboard net preserves opposite debts and only confirmed payments count", async () => {
  const user = await signup();
  const path = "personal/dashboard";
  assert.equal((await get(path, "")).status, 401);
  const read = async () => (await get(path, user.token)).data;
  assert.deepEqual(await read(), { owed: 0, receivable: 0, net: 0, groups: [] });
  const first = await sharedGroup(a, user);
  const second = await sharedGroup(a, user);
  await createForEdit({ groupId: first, splits: [{ user: user.id }] });
  await createForEdit({ groupId: second, paidBy: [{ user: user.id, amount: 1 }], splits: [{ user: a.id }] });
  const payment = await request("settlements", user.token, { groupId: first, toUser: a.id, amount: 0.99 });
  const pending = await read();
  assert.equal(pending.groups.length, 2);
  assert.equal(pending.owed, 1);
  assert.equal(pending.receivable, 1);
  assert.equal(pending.net, 0);
  const row = pending.groups.find(g => g.groupId === first);
  assert.deepEqual(row.people, [{ userId: a.id, name: "Test", net: -1 }]);
  assert.equal(row.settlements[0].status, "PENDING");
  const result = await request("settlements/" + payment.data.settlement._id + "/confirm",
    a.token, { status: "CONFIRMED" }, "PATCH");
  assert.equal(result.status, 200);
  const after = await read();
  assert.equal(after.owed, 0.01);
  assert.equal(after.net, 0.99);
  const analytics = (await get("personal/analytics", user.token)).data;
  assert.equal(analytics.share, 1);
  assert.equal(analytics.paid, 1);
  assert.equal(analytics.currentNet, 0.99);
});

test("chat persists, broadcasts to members and paginates newest first", async t => {
  const id = await sharedGroup(a, b);
  const path = "messages/" + id;
  const socket = io("http://localhost:" + (process.env.PORT || 5000), { auth: { token: b.token } });
  t.after(() => socket.disconnect());
  assert.ok((await socket.timeout(5000).emitWithAck("join_group", id)).success);
  const event = once(socket, "message:created", { signal: AbortSignal.timeout(5000) });
  const first = await request(path, a.token, { content: " Hi ", sender: b.id });
  assert.equal(first.status, 201);
  const message = first.data.message;
  assert.equal(message.sender._id, a.id);
  assert.equal(message.content, "Hi");
  assert.deepEqual((await event)[0], first.data);
  await request(path, b.token, { content: "Hello" });
  const page = (await get(path + "?limit=1", a.token)).data;
  assert.equal(page.messages[0].content, "Hello");
  const older = (await get(path + "?before=" + page.nextBefore, b.token)).data;
  assert.deepEqual(older, { messages: [message], nextBefore: null });
});

test("chat denies outsiders, invalid messages and invalid pagination", async () => {
  const path = "messages/" + groupId;
  const outsider = await signup();
  for (const [token, status] of [["",401],[outsider.token,403]]) {
    assert.equal((await get(path, token)).status, status);
    assert.equal((await request(path, token, { content: "Hi" })).status, status);
  }
  for (const content of [" ", 42, "a".repeat(2001)]) {
    assert.equal((await request(path, a.token, { content })).status, 400);
  }
  for (const query of ["limit=51", "before=x", "limit=0"]) {
    assert.equal((await get(path + "?" + query, a.token)).status, 400);
  }
});
