import { tokenCount } from "../../history/history";
import {
  forEachFileLine,
  inFolders,
  lastInFile,
  latestInFiles,
  transcriptFiles,
} from "../../history/transcripts";
import type { ChatContext } from "../../usage";
import { isRecord, validDate } from "../../validation";
import { codexSessionsPath } from "./codex";

/**
 * The context of the newest Codex chat in this window's folders, as its session log records it.
 * Codex writes the tokens of each request and the model's context window beside every token count.
 */

/**
 * The folder a log's session ran in, from its first line, or null when the session is not a chat.
 * A subagent's session, such as one reviewing the chat's commands, names the chat's folder too but
 * carries its own context, and its `source` names it as a subagent.
 */
export function sessionFolder(line: string): string | null {
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(record) || record.type !== "session_meta" || !isRecord(record.payload)) {
    return null;
  }
  const { cwd, source } = record.payload;
  return typeof cwd === "string" && cwd && !(isRecord(source) && "subagent" in source) ? cwd : null;
}

/** The context one log line records, or null for any other line. */
export function codexContext(line: string): ChatContext | null {
  if (!line.includes('"token_count"')) {
    return null;
  }
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(record) || !isRecord(record.payload) || record.payload.type !== "token_count") {
    return null;
  }
  const at = validDate(record.timestamp);
  const { info } = record.payload;
  // A count carrying only the account's limits has no `info`.
  if (!at || !isRecord(info) || !isRecord(info.last_token_usage)) {
    return null;
  }
  // Cached input is part of the input count, not added to it.
  const tokens = tokenCount(info.last_token_usage.input_tokens);
  const windowTokens = tokenCount(info.model_context_window);
  return tokens > 0 ? { at, tokens, windowTokens: windowTokens > 0 ? windowTokens : null } : null;
}

async function ranIn(file: string, folders: readonly string[]): Promise<boolean> {
  let matches = false;
  await forEachFileLine(file, (line) => {
    const folder = sessionFolder(line);
    matches = folder !== null && inFolders(folders, folder);
    return false;
  });
  return matches;
}

/**
 * The latest context recorded by a session in any of `folders` or their subfolders, or null. Never
 * throws. Codex compresses a log once its session ends, so only logs still uncompressed are read.
 * `wanted` is asked before each log is opened.
 */
export async function readCodexContext(
  folders: readonly string[],
  root = codexSessionsPath(),
  wanted: () => boolean = () => true,
): Promise<ChatContext | null> {
  if (folders.length === 0) {
    return null;
  }
  const files = await transcriptFiles(root, [".jsonl"]);
  return latestInFiles(
    files,
    async (file) =>
      (await ranIn(file, folders)) ? lastInFile(file, codexContext, { wanted }) : null,
    wanted,
  );
}
