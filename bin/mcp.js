#!/usr/bin/env node
import readline from "node:readline";
import { createConfigStore, resolveDataDir } from "../src/config_store.js";
import { createSearchRuntime } from "../src/search_runtime.js";
import { createMcpHandler } from "../src/mcp_server.js";

const dataDir = resolveDataDir(process.argv, process.env);
const configStore = createConfigStore({ dataDir });
const runtime = createSearchRuntime({ configStore });
const handle = createMcpHandler({ runtime });

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", async (line) => {
  const text = line.trim();
  if (text === "") return;
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    process.stdout.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } })}\n`
    );
    return;
  }
  try {
    const response = await handle(message);
    if (response !== undefined) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  } catch (error) {
    process.stderr.write(`agy-free-search mcp: ${error?.stack ?? error}\n`);
    if (message?.id !== undefined) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: "internal error" } })}\n`
      );
    }
  }
});
