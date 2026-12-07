import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const serverFile = fileURLToPath(new URL("../server.mjs", import.meta.url));
export const adminPassword = "local-test-password";

export async function testDirectory(t) {
  const harnessTemp = join(tmpdir(), "opencode");
  const parent = existsSync(harnessTemp) ? harnessTemp : tmpdir();
  const directory = await mkdtemp(join(parent, "ember-test-"));
  let running;
  t.after(async () => {
    await running?.stop();
    await rm(directory, { recursive: true, force: true });
  });
  return {
    directory,
    async start(siteUrl = "", overrides = {}) {
      await running?.stop();
      running = undefined;
      running = await startServer(directory, siteUrl, overrides);
      return running.origin;
    },
  };
}

async function startServer(directory, siteUrl, overrides) {
  const child = spawn(process.execPath, [serverFile], {
    env: {
      ...process.env, DATA_DIR: directory, HOST: "127.0.0.1", PORT: "0", ADMIN_PASSWORD: adminPassword,
      CUSTOMER_DATA_KEY: "", SECURE_COOKIES: "0", SITE_URL: siteUrl, ...overrides,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  let errorOutput = "";
  let output = "";
  child.stderr.on("data", (chunk) => { errorOutput += chunk; });
  async function stop() {
    child.kill();
    await closed;
  }
  try {
    const origin = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Server failed to start: ${errorOutput}`)), 5000);
      child.stdout.on("data", (chunk) => {
        output += chunk;
        const url = /Restaurant: (http:\/\/127\.0\.0\.1:\d+)/.exec(output)?.[1];
        if (url) {
          clearTimeout(timer);
          resolve(url);
        }
      });
      child.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once("close", () => {
        clearTimeout(timer);
        reject(new Error(`Server stopped: ${errorOutput}`));
      });
    });
    return { origin, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
