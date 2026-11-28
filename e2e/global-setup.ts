import { spawn, type ChildProcess } from "node:child_process";

const FIXTURE_PORT = Number(process.env.E2E_FIXTURE_PORT ?? 4321);

let server: ChildProcess;

export default async function globalSetup(): Promise<void> {
  server = spawn(process.execPath, ["scripts/fixture-server.mjs"], {
    cwd: process.cwd(),
    env: { ...process.env, FIXTURE_PORT: String(FIXTURE_PORT) },
    stdio: "ignore",
  });
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${FIXTURE_PORT}/`);
      if (response.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("E2E fixture server failed to start");
}
