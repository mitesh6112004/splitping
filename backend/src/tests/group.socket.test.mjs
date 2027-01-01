import { io } from "socket.io-client";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const URL = `http://localhost:${process.env.PORT || 5000}`;

let memberToken;
let nonMemberToken;
let groupId;
let memberUserId;

// Helper: Create a test user
const createUser = async () => {
  const response = await fetch(`${URL}/api/auth/signup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Test User",
      email: `test-${randomUUID()}@example.com`,
      password: "Test@123456",
    }),
  });

  assert.equal(response.status, 201);

  const data = await response.json();

  return data.accessToken;
};

// Setup: Create users and group before running tests
before(async () => {
  memberToken = await createUser();
  nonMemberToken = await createUser();

  const response = await fetch(`${URL}/api/groups`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${memberToken}`,
    },
    body: JSON.stringify({
      name: "Socket Test Group",
    }),
  });

  assert.equal(response.status, 201);

  const data = await response.json();

  groupId = data.group._id;
  memberUserId = data.group.members[0]._id;
});

// Helper: Establish socket connection
const connectSocket = (token) => {
  return new Promise((resolve, reject) => {
    const socket = io(URL, {
      auth: { token },
      reconnection: false,
      timeout: 5000,
    });

    socket.once("connect", () => {
      resolve(socket);
    });

    socket.once("connect_error", (error) => {
      socket.disconnect();
      reject(error);
    });
  });
};

// Test 1: Authorized group member
test("Should allow group member to join room", async () => {
  const socket = await connectSocket(memberToken);

  try {
    const response = await socket
      .timeout(5000)
      .emitWithAck("join_group", groupId);

    assert.equal(response.success, true);
    assert.equal(response.message, "Group joined successfully");
  } finally {
    socket.disconnect();
  }
});

// Test 2: Unauthorized group member
test("Should reject non-member from joining room", async () => {
  const socket = await connectSocket(nonMemberToken);

  try {
    const response = await socket
      .timeout(5000)
      .emitWithAck("join_group", groupId);

    assert.equal(response.success, false);
    assert.equal(response.message, "Access denied, not a group member");
  } finally {
    socket.disconnect();
  }
});

// Test 3: Invalid group ID
test("Should reject invalid group ID", async () => {
  const socket = await connectSocket(memberToken);

  try {
    const response = await socket
      .timeout(5000)
      .emitWithAck("join_group", "invalid-id");

    assert.equal(response.success, false);
    assert.equal(response.message, "Invalid group ID");
  } finally {
    socket.disconnect();
  }
});

// Test 4: Nonexistent group
test("Should reject nonexistent group", async () => {
  const socket = await connectSocket(memberToken);

  const fakeGroupId = randomUUID().replaceAll("-", "").slice(0, 24);

  try {
    const response = await socket
      .timeout(5000)
      .emitWithAck("join_group", fakeGroupId);

    assert.equal(response.success, false);
    assert.equal(response.message, "Group not found");
  } finally {
    socket.disconnect();
  }
});

// Test 5: Leave group
test("Should allow member to leave room", async () => {
  const socket = await connectSocket(memberToken);

  try {
    const joinResponse = await socket
      .timeout(5000)
      .emitWithAck("join_group", groupId);

    assert.equal(joinResponse.success, true);

    const leaveResponse = await socket
      .timeout(5000)
      .emitWithAck("leave_group", groupId);

    assert.equal(leaveResponse.success, true);
    assert.equal(leaveResponse.message, "Group left successfully");
  } finally {
    socket.disconnect();
  }
});

// Test 6: Unauthenticated connection
test("Should reject unauthenticated socket", async () => {
  await assert.rejects(connectSocket(), {
    message: "Access token missing",
  });
});

// Test 7: Private expense event delivery
test("Should send expense event only to group member", async () => {
  let memberSocket;
  let nonMemberSocket;

  try {
    memberSocket = await connectSocket(memberToken);
    nonMemberSocket = await connectSocket(nonMemberToken);

    const memberResponse = await memberSocket
      .timeout(5000)
      .emitWithAck("join_group", groupId);

    const nonMemberResponse = await nonMemberSocket
      .timeout(5000)
      .emitWithAck("join_group", groupId);

    assert.equal(memberResponse.success, true);
    assert.equal(nonMemberResponse.success, false);

    let memberEvent;
    let nonMemberReceived = false;

    memberSocket.on("expense:created", (data) => {
      memberEvent = data;
    });

    nonMemberSocket.on("expense:created", () => {
      nonMemberReceived = true;
    });

    const response = await fetch(`${URL}/api/expenses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${memberToken}`,
      },
      body: JSON.stringify({
        groupId: groupId,
        title: "Test Dinner",
        amount: 500,
        paidBy: [
          {
            user: memberUserId,
            amount: 500,
          },
        ],
        splitType: "EQUAL",
        splits: [
          {
            user: memberUserId,
          },
        ],
      }),
    });

    assert.equal(response.status, 201);

    const data = await response.json();

    // Wait for socket events to arrive
    await new Promise((resolve) => {
      setTimeout(resolve, 1000);
    });

    assert.ok(memberEvent);
    assert.equal(memberEvent.expense._id, data.expense._id);
    assert.equal(nonMemberReceived, false);
  } finally {
    if (memberSocket) {
      memberSocket.disconnect();
    }

    if (nonMemberSocket) {
      nonMemberSocket.disconnect();
    }
  }
});
