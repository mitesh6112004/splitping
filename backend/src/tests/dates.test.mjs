import test from "node:test";
import assert from "node:assert/strict";
import { dateRange, localDay, validDay } from "../utils/dates.ts";

test("India midnight and leap-year boundaries", () => {
  assert.equal(localDay(new Date("2025-12-31T18:29:59.999Z")), "2025-12-31");
  assert.equal(localDay(new Date("2025-12-31T18:30:00Z")), "2026-01-01");
  assert.ok(validDay("2024-02-29"));
  assert.equal(validDay("2025-02-29"), false);
  assert.equal(dateRange("today", "2025-01-01"), null);
  assert.equal(new Date(dateRange("week").from).getUTCDay(), 1);
});
