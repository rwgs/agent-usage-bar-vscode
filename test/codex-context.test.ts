import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  codexContext,
  readCodexContext,
  sessionFolder,
} from "../src/providers/codex/codex-context";

const FOLDER = path.join(os.tmpdir(), "work", "app");
const OTHER = path.join(os.tmpdir(), "work", "other");

function meta(cwd: unknown, source: unknown = "vscode"): string {
  return JSON.stringify({
    timestamp: "2025-12-06T09:00:00Z",
    type: "session_meta",
    payload: { cwd, source, base_instructions: "instructions that are not read" },
  });
}

/** How Codex 0.171 names a session it started for a subagent, such as its command reviewer. */
const SUBAGENT = { subagent: { other: "guardian" } };

/** The shape Codex writes beside every token count: totals, the last request, and the window. */
function count(timestamp: string, input: number, info?: unknown): string {
  return JSON.stringify({
    timestamp,
    type: "event_msg",
    payload: {
      type: "token_count",
      info:
        info === undefined
          ? {
              total_token_usage: { input_tokens: input * 10, total_tokens: input * 10 },
              last_token_usage: {
                input_tokens: input,
                cached_input_tokens: input - 540,
                output_tokens: 110,
                total_tokens: input + 110,
              },
              model_context_window: 828_400,
            }
          : info,
      rate_limits: null,
    },
  });
}

test("a token count gives the last request's input, cached included, out of the recorded window", () => {
  expect(codexContext(count("2025-12-06T10:00:00Z", 226_716))).toEqual({
    at: new Date("2025-12-06T10:00:00Z"),
    tokens: 226_716,
    windowTokens: 828_400,
  });
});

test("a count carrying only the account's limits, and other lines, give no context", () => {
  expect(codexContext(count("2025-12-06T10:00:00Z", 0, null))).toBeNull();
  expect(codexContext(meta(FOLDER))).toBeNull();
  expect(codexContext('{"token_count": not json')).toBeNull();
});

test("a count without a window still gives its tokens", () => {
  const line = count("2025-12-06T10:00:00Z", 0, { last_token_usage: { input_tokens: 5_000 } });
  expect(codexContext(line)).toMatchObject({ tokens: 5_000, windowTokens: null });
});

test("a log's first line names the folder its session ran in", () => {
  expect(sessionFolder(meta(FOLDER))).toBe(FOLDER);
  expect(sessionFolder(meta(""))).toBeNull();
  expect(sessionFolder(meta(FOLDER, SUBAGENT))).toBeNull();
  expect(sessionFolder(count("2025-12-06T10:00:00Z", 1))).toBeNull();
});

let root = "";

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "agent-usage-bar-codex-context-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function log(name: string, ...lines: string[]): Promise<void> {
  const directory = path.join(root, "2026", "12", "06");
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, name), `${lines.join("\n")}\n`, "utf8");
}

test("the newest count among this folder's sessions is the chat shown", async () => {
  await log("rollout-a.jsonl", meta(FOLDER), count("2025-12-06T09:30:00Z", 50_000));
  await log(
    "rollout-b.jsonl",
    meta(`${FOLDER}${path.sep}`),
    count("2025-12-06T10:00:00Z", 60_000),
    count("2025-12-06T10:05:00Z", 70_000),
    count("2025-12-06T10:06:00Z", 0, null),
  );

  expect((await readCodexContext([FOLDER], root))?.tokens).toBe(70_000);
});

test("a session started in a subfolder counts as this folder's chat", async () => {
  await log("rollout-a.jsonl", meta(FOLDER), count("2025-12-06T09:30:00Z", 50_000));
  await log(
    "rollout-b.jsonl",
    meta(path.join(FOLDER, "packages", "app")),
    count("2025-12-06T10:00:00Z", 60_000),
  );

  expect((await readCodexContext([FOLDER], root))?.tokens).toBe(60_000);
  expect((await readCodexContext([OTHER], root))?.tokens).toBeUndefined();
});

test("a subagent's session in the same folder is not the chat", async () => {
  await log("rollout-a.jsonl", meta(FOLDER), count("2025-12-06T09:30:00Z", 50_000));
  await log("rollout-b.jsonl", meta(FOLDER, SUBAGENT), count("2025-12-06T10:00:00Z", 20_000));

  expect((await readCodexContext([FOLDER], root))?.tokens).toBe(50_000);
  expect(await readCodexContext([FOLDER], root, () => false)).toBeNull();
});

test("another folder's session and a finished, compressed log are left out", async () => {
  await log("rollout-a.jsonl", meta(FOLDER), count("2025-12-06T09:30:00Z", 50_000));
  await log("rollout-b.jsonl", meta(OTHER), count("2025-12-06T10:00:00Z", 99_000));
  await log("rollout-c.jsonl.zst", "not a log this reader opens");

  expect((await readCodexContext([FOLDER], root))?.tokens).toBe(50_000);
  expect(await readCodexContext([], root)).toBeNull();
});
