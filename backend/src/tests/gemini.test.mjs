import { test } from "node:test";
import assert from "node:assert/strict";
import { generate } from "../utils/gemini.ts";

test("missing Gemini configuration does not attempt a paid call", async t => {
  delete process.env.GEMINI_API_KEY;
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected request"); });
  await assert.rejects(generate("test"), { status: 503 });
  assert.equal(fetch.mock.callCount(), 0);
});

test("unconfirmed billing tier and unapproved model fail before fetch", async t => {
  process.env.GEMINI_API_KEY = "mock";
  process.env.GEMINI_MODEL = "gemini-3.1-flash-lite";
  delete process.env.GEMINI_FREE_TIER_CONFIRMED;
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected request"); });
  await assert.rejects(generate("test"), { status: 503 });
  process.env.GEMINI_FREE_TIER_CONFIRMED = "true";
  process.env.GEMINI_MODEL = "unsupported";
  await assert.rejects(generate("test"), { status: 503 });
  assert.equal(fetch.mock.callCount(), 0);
});

test("quota errors preserve provider delay without retrying or changing model", async t => {
  process.env.GEMINI_API_KEY = "mock";
  process.env.GEMINI_FREE_TIER_CONFIRMED = "true";
  delete process.env.GEMINI_MODEL;
  const fetch = t.mock.method(globalThis, "fetch", () => Response.json({
    error: { details: [{ retryDelay: "3.2s" }] },
  }, { status: 429 }));
  await assert.rejects(generate("test"), { status: 429, retryAfter: 4 });
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(fetch.mock.calls[0].arguments[0].endsWith("/gemini-3.1-flash-lite:generateContent"));
  process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
  await assert.rejects(generate("test"), { status: 429 });
  assert.equal(fetch.mock.callCount(), 2);
  assert.ok(fetch.mock.calls[1].arguments[0].endsWith("/gemini-3.5-flash-lite:generateContent"));
});
