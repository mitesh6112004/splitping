import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const validAccessSecret = "a".repeat(64);
const validRefreshSecret = "b".repeat(64);

const loadConfig = (accessSecret, refreshSecret) => {
    return spawnSync(
        process.execPath,
        [
            "--import",
            "tsx",
            "-e",
            "import('./src/config/config.ts')"
        ],
        {
            env: {
                ...process.env,
                JWT_ACCESS_SECRET: accessSecret,
                JWT_REFRESH_SECRET: refreshSecret
            },
            encoding: "utf8"
        }
    );
};

// Test 1: Missing access secret
test("Should reject missing access secret", () => {
    const result = loadConfig("", validRefreshSecret);

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /JWT_ACCESS_SECRET is required/);
});

// Test 2: Missing refresh secret
test("Should reject missing refresh secret", () => {
    const result = loadConfig(validAccessSecret, "");

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /JWT_REFRESH_SECRET is required/);
});

// Test 3: Short secret
test("Should reject short JWT secret", () => {
    const result = loadConfig("123", validRefreshSecret);

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /at least 32 characters/);
});

// Test 4: Same access and refresh secret
test("Should reject identical JWT secrets", () => {
    const result = loadConfig(
        validAccessSecret,
        validAccessSecret
    );

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /secrets must be different/);
});

// Test 5: Valid configuration
test("Should accept valid JWT configuration", () => {
    const result = loadConfig(
        validAccessSecret,
        validRefreshSecret
    );

    assert.equal(result.status, 0);
});