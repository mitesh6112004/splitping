import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { createServer } from "node:net";
import mongoose from "mongoose";

// Never reuse the developer's database, login tokens or running API server.
const db = "splitping_test_" + randomUUID().replaceAll("-", "");
const uri = "mongodb://127.0.0.1:27017/" + db;
const probe = createServer().listen(0);
await once(probe, "listening");
const port = probe.address().port;
probe.close();
await once(probe, "close");

const env = {
  ...process.env, PORT: String(port), NODE_ENV: "test", MONGO_URI: uri,
  JWT_ACCESS_SECRET: randomUUID(), JWT_REFRESH_SECRET: randomUUID(),
  JWT_ACCESS_EXPIRES_IN: "15m", JWT_REFRESH_EXPIRES_IN: "7d",
  GEMINI_MODEL: "gemini-3.1-flash-lite", GEMINI_FREE_TIER_CONFIRMED: "true",
  GEMINI_API_KEY: "mock", SPLITPING_MOCK_AI: "1",
};

await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
const server = spawn(process.execPath, [
  "--import", "tsx", "--import", "./src/tests/mock-gemini.mjs", "src/server.ts",
], { env, stdio: ["ignore", "pipe", "inherit"] });

try {
  await new Promise((resolve, reject) => {
    server.stdout.on("data", data => {
      if (data.toString().includes("SplitPing server running")) resolve();
    });
    server.once("error", reject);
    server.once("exit", () => reject(new Error("Test API failed to start")));
  });
  const signup = await fetch(`http://localhost:${port}/api/auth/signup`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Socket", email: randomUUID() + "@example.com", password: randomUUID() }),
  });
  if (!signup.ok) throw new Error("Test user creation failed");
  env.TEST_ACCESS_TOKEN = (await signup.json()).accessToken;
  const files = readdirSync("src/tests").filter(name => name.endsWith(".test.mjs"));
  const tests = spawn(process.execPath, [
    "--import", "tsx", "--test", ...files.map(name => "src/tests/" + name),
  ], { env, stdio: "inherit" });
  process.exitCode = (await once(tests, "exit"))[0] ?? 1;
} finally {
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, "exit");
    server.kill();
    await stopped;
  }
  try {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
}
