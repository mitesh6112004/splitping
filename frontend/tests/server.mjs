import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createServer } from "vite";
import { createRequire } from "node:module";
const mongo = createRequire(
  new URL("../../backend/package.json", import.meta.url),
)("mongoose");
const db = "splitping_test_" + randomUUID().replaceAll("-", "");
const uri = "mongodb://127.0.0.1:27017/" + db;
await mongo.connect(uri, { serverSelectionTimeoutMS: 4000 });
const env = {
  ...process.env,
  PORT: "5199",
  NODE_ENV: "test",
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_REFRESH_EXPIRES_IN: "7d",
  MONGO_URI: uri,
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
  GEMINI_API_KEY: "mock",
  GEMINI_FREE_TIER_CONFIRMED: "true",
  GEMINI_MODEL: "gemini-3.1-flash-lite",
};
const child = spawn(
  process.execPath,
  [
    "--import",
    "tsx",
    "--import",
    "./src/tests/mock-gemini.mjs",
    "src/server.ts",
  ],
  { cwd: "../backend", env, stdio: ["ignore", "pipe", "inherit"] },
);
let vite;
try {
  await new Promise((ok, bad) => {
    child.stdout.on("data", (d) => {
      if (String(d).includes("server running")) ok();
    });
    child.once("exit", () => bad(Error("Test API failed to start")));
  });
  process.env.API_TARGET = "http://127.0.0.1:5199";
  vite = await createServer({
    server: { host: "127.0.0.1", port: 5198, strictPort: true },
  });
  await vite.listen();
  const suite = spawn(
    process.execPath,
    ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)],
    { stdio: "inherit" },
  );
  process.exitCode = (await once(suite, "exit"))[0] ?? 1;
} finally {
  await vite?.close();
  child.kill();
  try {
    if (mongo.connection.name === db) await mongo.connection.dropDatabase();
  } finally {
    await mongo.disconnect();
  }
}
