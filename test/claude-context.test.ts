import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  claudeContext,
  projectDirectoryName,
  readClaudeContext,
} from "../src/providers/claude/claude-context";

const FOLDER = path.join(os.tmpdir(), "work", "my_app");
/** Shares FOLDER's transcript directory, since both names turn into `my-app`. */
const TWIN = path.join(os.tmpdir(), "work", "my-app");
const OTHER = path.join(os.tmpdir(), "work", "other");

const anywhere = (): boolean => true;

/** The fields Claude Code records on an assistant message, with content that is never read. */
function reply(timestamp: string, usage: Record<string, unknown>, extra = {}): string {
  return JSON.stringify({
    type: "assistant",
    timestamp,
    isSidechain: false,
    cwd: FOLDER,
    message: { id: `msg_${timestamp}`, model: "claude-opus-5-5", content: "not read", usage },
    ...extra,
  });
}

const USAGE = {
  input_tokens: 2,
  cache_creation_input_tokens: 2_858,
  cache_read_input_tokens: 57_898,
  output_tokens: 1_078,
};

function boundary(timestamp: string, postTokens: unknown): string {
  return JSON.stringify({
    type: "system",
    subtype: "compact_boundary",
    timestamp,
    isSidechain: false,
    cwd: FOLDER,
    compactMetadata: { trigger: "auto", preTokens: 314_709, postTokens },
  });
}

test("a reply's context is everything its request sent, cached or not, without the reply", () => {
  expect(claudeContext(reply("2025-12-06T10:00:00Z", USAGE), anywhere)).toEqual({
    at: new Date("2025-12-06T10:00:00Z"),
    tokens: 60_758,
    windowTokens: null,
  });
});

test("a subagent's request, a local notice, and other lines say nothing of the chat's context", () => {
  const subagent = reply("2025-12-06T10:00:00Z", USAGE, { isSidechain: true });
  expect(claudeContext(subagent, anywhere)).toBeNull();
  const notice = { model: "<synthetic>", content: "not read", usage: USAGE };
  const local = reply("2025-12-06T10:00:00Z", USAGE, { message: notice });
  expect(claudeContext(local, anywhere)).toBeNull();
  expect(claudeContext(reply("2025-12-06T10:00:00Z", { output_tokens: 5 }), anywhere)).toBeNull();
  expect(claudeContext('{"type":"user","message":{"content":"usage"}}', anywhere)).toBeNull();
  expect(claudeContext('{"usage": not json', anywhere)).toBeNull();
});

test("a compaction leaves the context its boundary records, until the next reply", () => {
  expect(claudeContext(boundary("2025-12-06T10:00:00Z", 19_013), anywhere)?.tokens).toBe(19_013);
  expect(claudeContext(boundary("2025-12-06T10:00:00Z", undefined), anywhere)).toBeNull();
});

test("a line counts only where it was written in an accepted folder, and says where", () => {
  const line = reply("2025-12-06T10:00:00Z", USAGE);
  expect(claudeContext(line, (cwd) => cwd === FOLDER)?.tokens).toBe(60_758);
  expect(claudeContext(line, (cwd) => cwd === TWIN)).toBeNull();
  const unplaced = reply("2025-12-06T10:00:00Z", USAGE, { cwd: undefined });
  expect(claudeContext(unplaced, anywhere)).toBeNull();
});

test("a folder's sessions sit in a directory named for its path, punctuation turned to dashes", () => {
  expect(projectDirectoryName(String.raw`c:\Users\me\my_app`)).toBe("c--Users-me-my-app");
  expect(projectDirectoryName("/home/me/my_app")).toBe("-home-me-my-app");
});

let root = "";

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "agent-usage-bar-claude-context-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function session(folder: string, name: string, ...lines: string[]): Promise<string> {
  const directory = path.join(root, projectDirectoryName(folder));
  await fs.mkdir(directory, { recursive: true });
  const file = path.join(directory, name);
  await fs.writeFile(file, `${lines.join("\n")}\n`, "utf8");
  return file;
}

test("the newest reply among this folder's sessions is the chat shown", async () => {
  await session(FOLDER, "a.jsonl", reply("2025-12-06T09:00:00Z", { input_tokens: 100 }));
  await session(
    FOLDER,
    "b.jsonl",
    reply("2025-12-06T10:00:00Z", { input_tokens: 200 }),
    '{"type":"user","timestamp":"2025-12-06T10:01:00Z"}',
  );

  expect((await readClaudeContext([FOLDER], root))?.tokens).toBe(200);
});

test("another folder's sessions and a subagent's transcript are left out", async () => {
  await session(FOLDER, "a.jsonl", reply("2025-12-06T09:00:00Z", { input_tokens: 100 }));
  await session(
    OTHER,
    "b.jsonl",
    reply("2025-12-06T10:00:00Z", { input_tokens: 999 }, { cwd: OTHER }),
  );
  const subagents = path.join(root, projectDirectoryName(FOLDER), "a", "subagents");
  await fs.mkdir(subagents, { recursive: true });
  await fs.writeFile(
    path.join(subagents, "agent-1.jsonl"),
    reply("2025-12-06T11:00:00Z", { input_tokens: 555 }),
  );

  expect((await readClaudeContext([FOLDER], root))?.tokens).toBe(100);
});

test("a chat in a folder sharing the transcript directory is not this folder's chat", async () => {
  await session(FOLDER, "a.jsonl", reply("2025-12-06T09:00:00Z", { input_tokens: 100 }));
  await session(
    TWIN,
    "b.jsonl",
    reply("2025-12-06T10:00:00Z", { input_tokens: 999 }, { cwd: TWIN }),
  );

  expect((await readClaudeContext([FOLDER], root))?.tokens).toBe(100);
  expect((await readClaudeContext([TWIN], root))?.tokens).toBe(999);
});

test("a session started in a subfolder counts, and a sibling sharing the name's start does not", async () => {
  const sub = path.join(FOLDER, "packages", "app");
  const sibling = path.join(os.tmpdir(), "work", "my_app-2");
  await session(sub, "a.jsonl", reply("2025-12-06T09:00:00Z", { input_tokens: 100 }, { cwd: sub }));
  await session(
    sibling,
    "b.jsonl",
    reply("2025-12-06T10:00:00Z", { input_tokens: 999 }, { cwd: sibling }),
  );

  expect((await readClaudeContext([FOLDER], root))?.tokens).toBe(100);
});

test("no transcript is opened once the read is no longer wanted", async () => {
  await session(FOLDER, "a.jsonl", reply("2025-12-06T09:00:00Z", { input_tokens: 100 }));

  expect(await readClaudeContext([FOLDER], root, () => false)).toBeNull();
});

test("no folder, no sessions, or no transcript directory gives no context", async () => {
  await session(OTHER, "b.jsonl", reply("2025-12-06T10:00:00Z", { input_tokens: 999 }));

  expect(await readClaudeContext([], root)).toBeNull();
  expect(await readClaudeContext([FOLDER], root)).toBeNull();
  expect(await readClaudeContext([FOLDER], path.join(root, "missing"))).toBeNull();
});
