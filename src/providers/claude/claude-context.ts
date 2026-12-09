import * as fs from "node:fs/promises";
import * as path from "node:path";
import { tokenCount } from "../../history/history";
import { inFolders, lastInFile, latestInFiles } from "../../history/transcripts";
import type { ChatContext } from "../../usage";
import { isRecord, validDate } from "../../validation";
import { claudeSessionsPath } from "./claude";
import { SYNTHETIC_MODEL } from "./claude-history";

/**
 * The context of the newest Claude Code chat in this window's folders, as its transcript records it.
 * Claude Code records the tokens each request sent but not the size of the model's window, which
 * depends on settings the transcript does not name, so no percentage is derived.
 */

/**
 * Claude Code keeps a folder's sessions in a directory named after the folder's path, with every
 * character other than a letter or digit replaced by `-`.
 */
export function projectDirectoryName(folder: string): string {
  return folder.replace(/[^a-zA-Z0-9]/g, "-");
}

/** Windows paths ignore case, and VS Code and a terminal can spell the drive letter differently. */
function comparable(name: string): string {
  return process.platform === "win32" ? name.toLowerCase() : name;
}

/**
 * The context one transcript line records, or null for any other line, or for a line written in a
 * folder `inFolder` refuses.
 */
export function claudeContext(
  line: string,
  inFolder: (cwd: string) => boolean,
): ChatContext | null {
  if (!line.includes('"usage"') && !line.includes('"compact_boundary"')) {
    return null;
  }
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  // A subagent's requests carry its own context, not the chat's.
  if (
    !isRecord(record) ||
    record.isSidechain === true ||
    typeof record.cwd !== "string" ||
    !inFolder(record.cwd)
  ) {
    return null;
  }
  const at = validDate(record.timestamp);
  if (!at) {
    return null;
  }
  // Until the first reply after a compaction, the boundary says what the context was left holding.
  if (record.type === "system" && record.subtype === "compact_boundary") {
    const tokens = isRecord(record.compactMetadata)
      ? tokenCount(record.compactMetadata.postTokens)
      : 0;
    return tokens > 0 ? { at, tokens, windowTokens: null } : null;
  }
  if (record.type !== "assistant" || !isRecord(record.message)) {
    return null;
  }
  const { message } = record;
  const { usage } = message;
  if (message.model === SYNTHETIC_MODEL || !isRecord(usage)) {
    return null;
  }
  // Everything the request sent, cached or not; the reply is not yet part of it.
  const tokens =
    tokenCount(usage.input_tokens) +
    tokenCount(usage.cache_creation_input_tokens) +
    tokenCount(usage.cache_read_input_tokens);
  return tokens > 0 ? { at, tokens, windowTokens: null } : null;
}

async function sessionFiles(directory: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    // Subagent transcripts sit in folders beneath, so only the directory's own files are chats.
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
      .map((entry) => path.join(directory, entry.name));
  } catch {
    return [];
  }
}

/**
 * The latest context recorded by a session in any of `folders` or their subfolders, or null. Never
 * throws. A session keeps its transcripts under the name of the folder it started in, so one started
 * in a subfolder is under a name that starts with the folder's and a dash. So is a sibling's, such as
 * `my-app-2`, and two folders can share a name, as `my-app` and `my_app` do, so each line's own folder
 * decides. `wanted` is asked before each transcript is opened.
 */
export async function readClaudeContext(
  folders: readonly string[],
  root = claudeSessionsPath(),
  wanted: () => boolean = () => true,
): Promise<ChatContext | null> {
  const names = folders.map((folder) => comparable(projectDirectoryName(folder)));
  if (names.length === 0) {
    return null;
  }
  const holds = (directory: string): boolean => {
    const candidate = comparable(directory);
    return names.some((name) => candidate === name || candidate.startsWith(`${name}-`));
  };
  let directories: string[];
  try {
    directories = (await fs.readdir(root)).filter(holds);
  } catch {
    return null;
  }
  const files = await Promise.all(
    directories.map((directory) => sessionFiles(path.join(root, directory))),
  );
  const pick = (line: string): ChatContext | null =>
    claudeContext(line, (cwd) => inFolders(folders, cwd));
  return latestInFiles(files.flat(), (file) => lastInFile(file, pick, { wanted }), wanted);
}
