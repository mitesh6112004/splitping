import {io} from "socket.io-client";
import {test} from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import "dotenv/config";
import { randomBytes } from "node:crypto";

const URL = `http://localhost:${process.env.PORT || 5000}`;

const connectSocket = (token) => {
    return new Promise((resolve, reject) => {
        const socket = io(URL, {
            auth : {token},
            reconnection : false,
            timeout : 5000
        });

        socket.on("connect", () => {
            socket.disconnect();
            resolve("Connected");
        });

        socket.on("connect_error", (error) => {
            socket.disconnect();
            reject(error);
        });
    });
};

// Test 1: Invalid access token
test("Should reject invalid token", async () => {
    await assert.rejects(
        connectSocket("invalid-token"),
        {
            message : "Authentication failed"
        }
    );
});

// Test 2: Missing access token
test("Should reject connection without token", async () => {
    await assert.rejects(
        connectSocket(),
        {
            message : "Access token missing"
        }
    )
})

// Test 3: Valid access token
test("Should accept valid token", async () => {
    const token = process.env.TEST_ACCESS_TOKEN;

    assert.ok(token, "Test access token is required");

    const result = await connectSocket(token);

    assert.equal(result, "Connected");
});

test("Should reject expired token", async () => {
  const secret = process.env.JWT_ACCESS_SECRET;

  assert.ok(secret, "JWT secret is required");

  const decoded = jwt.verify(process.env.TEST_ACCESS_TOKEN, secret);

  const expiredToken = jwt.sign(
    {
      userId: decoded.userId,
      tokenVersion: decoded.tokenVersion,
    },
    secret,
    {
      expiresIn: -1,
    },
  );

  await assert.rejects(connectSocket(expiredToken), {
    message: "Authentication failed",
  });
});

test("Should reject old token version", async () => {
  const secret = process.env.JWT_ACCESS_SECRET;

  const decoded = jwt.verify(process.env.TEST_ACCESS_TOKEN, secret);

  const oldToken = jwt.sign(
    {
      userId: decoded.userId,
      tokenVersion: decoded.tokenVersion - 1,
    },
    secret,
    {
      expiresIn: "15m",
    },
  );

  await assert.rejects(connectSocket(oldToken), { message: "Session expired" });
});

test("Should reject nonexistent user", async () => {
  const secret = process.env.JWT_ACCESS_SECRET;

  const fakeUserId = randomBytes(12).toString("hex");

  const token = jwt.sign(
    {
      userId: fakeUserId,
      tokenVersion: 0,
    },
    secret,
    {
      expiresIn: "15m",
    },
  );

  await assert.rejects(connectSocket(token), { message: "Session expired" });
});
