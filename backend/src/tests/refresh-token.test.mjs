import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import mongoose from "mongoose";

const URL = `http://localhost:${process.env.PORT || 5000}`;
const testEmails = [];

// Connect to database before testing
before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
});

// Delete only users created by these tests
after(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.collection("users").deleteMany({
        email: { $in: testEmails },
      });
    }
  } finally {
    await mongoose.disconnect();
  }
});

// Helper: Calculate expected token hash
const hashToken = (token) => {
  return createHash("sha256").update(token).digest("hex");
};

// Helper: Send API request
const authRequest = async (path, body = {}, cookie) => {
  const headers = {
    "Content-Type": "application/json",
  };

  if (cookie) {
    headers.Cookie = cookie;
  }

  return fetch(`${URL}/api/auth/${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
};

// Helper: Extract refresh token cookie
const getCookie = (response) => {
  const cookie = response.headers.get("set-cookie");

  assert.ok(cookie, "Refresh token cookie is missing");

  return cookie.split(";")[0];
};

// Helper: Get original token from cookie
const getToken = (cookie) => {
  return cookie.split("=")[1];
};

// Helper: Create a new test user
const createUser = async () => {
  const email = `test-${randomUUID()}@example.com`;
  const password = "Test@123456";

  testEmails.push(email);

  const response = await authRequest("signup", {
    name: "Refresh Token Test User",
    email,
    password,
  });

  assert.equal(response.status, 201);

  return {
    email,
    password,
    cookie: getCookie(response),
  };
};

// Helper: Find user directly in MongoDB
const getStoredUser = async (email) => {
  const user = await mongoose.connection.collection("users").findOne({ email });

  assert.ok(user, "Test user not found");

  return user;
};

// Test 1: Signup stores refresh token hash
test("Should store hashed refresh token on signup", async () => {
  const user = await createUser();
  const storedUser = await getStoredUser(user.email);

  const token = getToken(user.cookie);

  assert.equal(storedUser.refreshTokenHash, hashToken(token));

  assert.equal(storedUser.refreshTokenHash.length, 64);
});

// Test 2: Login stores new refresh token hash
test("Should store new refresh token hash on login", async () => {
  const user = await createUser();

  const response = await authRequest("login", {
    email: user.email,
    password: user.password,
  });

  assert.equal(response.status, 200);

  const newCookie = getCookie(response);
  const storedUser = await getStoredUser(user.email);

  assert.notEqual(newCookie, user.cookie);

  assert.equal(storedUser.refreshTokenHash, hashToken(getToken(newCookie)));
});

// Test 3: Original token must not be stored
test("Should not store plaintext refresh token", async () => {
  const user = await createUser();
  const storedUser = await getStoredUser(user.email);

  assert.notEqual(storedUser.refreshTokenHash, getToken(user.cookie));

  assert.equal(Object.hasOwn(storedUser, "refreshToken"), false);
});

// Test 4: Valid refresh token
test("Should accept valid refresh token", async () => {
  const user = await createUser();

  const response = await authRequest("refresh", {}, user.cookie);

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.equal(typeof data.accessToken, "string");
  assert.ok(data.accessToken);
});

// Test 5: Invalid refresh token
test("Should reject invalid refresh token", async () => {
  const response = await authRequest(
    "refresh",
    {},
    "refreshToken=invalid-token",
  );

  assert.equal(response.status, 401);
});

// Test 6: Old rotated token
test("Should reject old refresh token after rotation", async () => {
  const user = await createUser();

  const firstResponse = await authRequest("refresh", {}, user.cookie);

  assert.equal(firstResponse.status, 200);

  const secondResponse = await authRequest("refresh", {}, user.cookie);

  assert.equal(secondResponse.status, 401);
});

// Test 7: Refresh token hash update
test("Should update stored hash after refresh", async () => {
  const user = await createUser();

  const oldUser = await getStoredUser(user.email);

  const response = await authRequest("refresh", {}, user.cookie);

  assert.equal(response.status, 200);

  const newCookie = getCookie(response);
  const updatedUser = await getStoredUser(user.email);

  assert.notEqual(oldUser.refreshTokenHash, updatedUser.refreshTokenHash);

  assert.equal(updatedUser.refreshTokenHash, hashToken(getToken(newCookie)));
});

// Test 8: Logout clears token hash
test("Should clear refresh token hash on logout", async () => {
  const user = await createUser();

  const response = await authRequest("logout", {}, user.cookie);

  assert.equal(response.status, 200);

  const storedUser = await getStoredUser(user.email);

  assert.equal(storedUser.refreshTokenHash, "");
});

// Test 9: Refresh after logout
test("Should reject refresh token after logout", async () => {
  const user = await createUser();

  const logoutResponse = await authRequest("logout", {}, user.cookie);

  assert.equal(logoutResponse.status, 200);

  const response = await authRequest("refresh", {}, user.cookie);

  assert.equal(response.status, 401);
});


test("Should allow only one concurrent refresh request", async () => {
  const user = await createUser();

  const oldUser = await getStoredUser(user.email);

  const responses = await Promise.all([
    authRequest("refresh", {}, user.cookie),
    authRequest("refresh", {}, user.cookie),
    authRequest("refresh", {}, user.cookie),
  ]);

  const successful = responses.filter((response) => response.status === 200);

  const rejected = responses.filter((response) => response.status === 401);

  assert.equal(successful.length, 1);
  assert.equal(rejected.length, 2);

  const updatedUser = await getStoredUser(user.email);

  assert.equal(updatedUser.tokenVersion, oldUser.tokenVersion + 1);

  const newCookie = getCookie(successful[0]);

  assert.equal(updatedUser.refreshTokenHash, hashToken(getToken(newCookie)));
});
