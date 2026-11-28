import { spawn, type ChildProcess } from "node:child_process";

let server: ChildProcess | undefined;

export default async function globalTeardown(): Promise<void> {
  if (!server) return;
  server.kill();
  server = undefined;
}
