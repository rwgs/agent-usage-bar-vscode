import { rmSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  forEachTranscriptLine,
  inFolders,
  lastInFile,
  latestInFiles,
} from "../src/history/transcripts";

/**
 * Real files, because the cases that matter are where the stream cuts the text: a transcript is
 * delivered in chunks whose edges fall inside a line and inside a character.
 */

let root = "";

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "agent-usage-bar-transcripts-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function lines(since = 0): Promise<string[]> {
  const read: string[] = [];
  await forEachTranscriptLine(root, since, (line) => read.push(line));
  return read;
}

test("a line longer than one chunk arrives whole, with its multi-byte characters intact", async () => {
  const long = JSON.stringify({ text: "é".repeat(200_000) });
  await fs.writeFile(path.join(root, "session.jsonl"), `{"a":1}\n${long}\n{"b":2}\n`, "utf8");

  expect(await lines()).toEqual(['{"a":1}', long, '{"b":2}']);
});

test("a last line still being written is handed over, and empty lines are not", async () => {
  await fs.writeFile(path.join(root, "session.jsonl"), '{"a":1}\n\n{"b":2}', "utf8");

  expect(await lines()).toEqual(['{"a":1}', '{"b":2}']);
});

test("only a line feed ends a line, since a JSON string may hold the other separators", async () => {
  const separators = '{"text":"one two three\rfour"}';
  await fs.writeFile(path.join(root, "session.jsonl"), `${separators}\n`, "utf8");

  expect(await lines()).toEqual([separators]);
});

test("a file removed after it was listed is passed over without ending the scan", async () => {
  const names = ["a", "b", "c"];
  await Promise.all(
    names.map((name) => fs.writeFile(path.join(root, `${name}.jsonl`), `${name}\n`, "utf8")),
  );

  // Directory order differs by filesystem, so the file to remove is chosen once the first is read.
  const read: string[] = [];
  let removed = "";
  await forEachTranscriptLine(root, 0, (line) => {
    read.push(line);
    if (!removed) {
      removed = names.find((name) => name !== line) ?? "";
      rmSync(path.join(root, `${removed}.jsonl`));
    }
  });

  expect(read).toHaveLength(2);
  expect(read).not.toContain(removed);
});

test("a file last written before the scan's start is not opened", async () => {
  const stale = path.join(root, "stale.jsonl");
  await fs.writeFile(stale, '{"old":1}\n', "utf8");
  await fs.utimes(stale, new Date(1_000), new Date(1_000));
  await fs.writeFile(path.join(root, "fresh.jsonl"), '{"new":1}\n', "utf8");

  expect(await lines(2_000)).toEqual(['{"new":1}']);
});

function numbered(line: string): number | null {
  const match = /^\{"n":(\d+)\}$/.exec(line);
  return match ? Number(match[1]) : null;
}

test("the last accepted line is found in the file's end, and a line cut there is not trusted", async () => {
  const file = path.join(root, "session.jsonl");
  await fs.writeFile(file, '{"n":1}\n{"n":2}\n{"skip":true}\n', "utf8");
  expect(await lastInFile(file, numbered)).toBe(2);

  // The last 8 bytes are `{"n":9}` and a line feed, cut from a line the reader refuses whole.
  await fs.writeFile(file, '{"n":1}\nxx{"n":9}\n', "utf8");
  expect(await lastInFile(file, numbered, { tailBytes: 8 })).toBe(1);
});

test("a match behind the end read is looked for once further back, but no further", async () => {
  const file = path.join(root, "session.jsonl");
  const filler = JSON.stringify({ text: "x".repeat(5_000) });
  await fs.writeFile(file, `{"n":1}\n{"n":7}\n${filler}\n${filler}\n`, "utf8");

  expect(await lastInFile(file, numbered, { tailBytes: 1_000 })).toBe(7);
  expect(await lastInFile(file, numbered, { tailBytes: 1_000, maxTailBytes: 8_000 })).toBeNull();
});

test("a file is not read once the read is no longer wanted", async () => {
  const file = path.join(root, "session.jsonl");
  await fs.writeFile(file, '{"n":1}\n', "utf8");
  let asked = 0;

  expect(await lastInFile(file, numbered, { wanted: () => (asked += 1) > 1 })).toBeNull();
  expect(asked).toBe(1);
});

test("a folder holds its subfolders, but not a sibling, its parent, or a path elsewhere", () => {
  const folder = path.join(root, "work", "my_app");
  expect(inFolders([folder], folder)).toBe(true);
  expect(inFolders([folder], path.join(folder, "src", "ui"))).toBe(true);
  expect(inFolders([folder], path.join(root, "work", "my-app"))).toBe(false);
  expect(inFolders([folder], path.join(root, "work", "my_app2"))).toBe(false);
  expect(inFolders([folder], path.join(root, "work"))).toBe(false);
  expect(inFolders([path.join(root, "other"), folder], path.join(folder, "src"))).toBe(true);
  expect(inFolders([], folder)).toBe(false);
});

test("the latest record wins over the newest file, and older files are not read", async () => {
  const at = (iso: string): Date => new Date(iso);
  const files = ["old", "written-late", "newest"].map((name) => path.join(root, name));
  await Promise.all(files.map((file) => fs.writeFile(file, "", "utf8")));
  const [old = "", late = "", newest = ""] = files;
  // `newest` was written last but holds an earlier record than `written-late`.
  await fs.utimes(old, at("2025-01-01T08:00:00Z"), at("2025-01-01T08:00:00Z"));
  await fs.utimes(late, at("2025-01-01T11:00:00Z"), at("2025-01-01T11:00:00Z"));
  await fs.utimes(newest, at("2025-01-01T12:00:00Z"), at("2025-01-01T12:00:00Z"));
  const records: Record<string, Date> = {
    [old]: at("2025-01-01T07:00:00Z"),
    [late]: at("2025-01-01T10:00:00Z"),
    [newest]: at("2025-01-01T09:00:00Z"),
  };
  const read: string[] = [];

  const latest = await latestInFiles([...files, path.join(root, "gone")], (file) => {
    read.push(file);
    const recorded = records[file];
    return Promise.resolve(recorded ? { at: recorded } : null);
  });

  expect(latest?.at).toEqual(at("2025-01-01T10:00:00Z"));
  expect(read).toEqual([newest, late]);
});
