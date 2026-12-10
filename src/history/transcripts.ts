import { createReadStream, type Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { pipeline, type Transform } from "node:stream";
import * as zlib from "node:zlib";

/**
 * Provider transcripts are read for their recorded numbers only. Each line goes to the provider's
 * handler, which extracts a sample or a token count; no message content is kept or shown.
 */

/**
 * Directory depth is bounded because a transcript tree is shallow by construction, and the file
 * count because a scan runs on a filesystem event.
 */
const MAX_DEPTH = 8;
const MAX_FILES = 20_000;

async function directories(
  root: string,
  depth: number,
  found: string[],
  suffixes: readonly string[],
): Promise<void> {
  if (depth > MAX_DEPTH || found.length >= MAX_FILES) {
    return;
  }
  let entries: Dirent[];
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    // A directory that cannot be listed is not an error worth surfacing; history is best effort.
    return;
  }
  const nested: Promise<void>[] = [];
  for (const entry of entries) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      nested.push(directories(entryPath, depth + 1, found, suffixes));
    } else if (entry.isFile() && suffixes.some((suffix) => entry.name.endsWith(suffix))) {
      found.push(entryPath);
    }
  }
  await Promise.all(nested);
}

/** Every file under `root` whose name ends with one of `suffixes`, within the bounds of a scan. */
export async function transcriptFiles(
  root: string,
  suffixes: readonly string[],
): Promise<string[]> {
  const found: string[] = [];
  await directories(root, 0, found, suffixes);
  return found;
}

function hasZstd(module: object): module is { createZstdDecompress: () => Transform } {
  return "createZstdDecompress" in module && typeof module.createZstdDecompress === "function";
}

/** Node decompresses zstd from 22.15, and the bundle targets Node 20, so it is looked up when used. */
function zstdDecompressor(): Transform | null {
  return hasZstd(zlib) ? zlib.createZstdDecompress() : null;
}

/** Codex compresses a session's log with zstd once the session ends. */
export function canReadZstd(): boolean {
  return zstdDecompressor() !== null;
}

/**
 * Modification time is the only reliable filter. A resumed session appends to its original file,
 * so neither the file name nor Codex's dated folders tell which days a file holds. A file with a
 * day's records cannot have been last written before that day.
 */
async function changedSince(files: readonly string[], since: number): Promise<string[]> {
  const modified = await Promise.all(
    files.map((file) =>
      fs.stat(file).then(
        (stats) => stats.mtimeMs,
        // A file removed between listing and checking is skipped.
        () => 0,
      ),
    ),
  );
  return files.filter((_, index) => (modified[index] ?? 0) >= since);
}

function fileText(file: string): AsyncIterable<string> {
  const decompress = file.endsWith(".zst") ? zstdDecompressor() : null;
  if (!decompress) {
    return createReadStream(file, "utf8") as AsyncIterable<string>;
  }
  // Unlike a bare pipe, a pipeline closes the file when reading stops early or fails.
  return pipeline(createReadStream(file), decompress, () => {}).setEncoding(
    "utf8",
  ) as AsyncIterable<string>;
}

/**
 * Streamed because one long session's transcript reaches tens of megabytes, and the session being
 * written is read again by every scan. `readline` is not used: it also breaks lines at `\r` and
 * U+2028, which are valid inside a JSON string. A file ending in `.zst` is decompressed. Reading
 * stops when `onLine` returns false.
 */
export async function forEachFileLine(
  file: string,
  onLine: (line: string) => boolean | void,
): Promise<void> {
  let rest = "";
  for await (const chunk of fileText(file)) {
    const end = chunk.lastIndexOf("\n");
    if (end === -1) {
      rest += chunk;
      continue;
    }
    for (const line of (rest + chunk.slice(0, end)).split("\n")) {
      if (line && onLine(line) === false) {
        return;
      }
    }
    rest = chunk.slice(end + 1);
  }
  if (rest) {
    onLine(rest);
  }
}

/** Enough for a transcript's last few records. */
const TAIL_BYTES = 1024 * 1024;

/**
 * How far back a record is looked for when the first tail has none. A large tool result, such as an
 * image, can follow the last record, but the session being written can reach tens of megabytes and
 * is read again after every write, so the search stops here rather than reading the whole file.
 */
const MAX_TAIL_BYTES = 16 * TAIL_BYTES;

/** What `pick` gives for the last line it accepts from `start` to the end of `file`, or null. */
async function lastFrom<T>(
  file: string,
  start: number,
  pick: (line: string) => T | null,
): Promise<T | null> {
  let text = "";
  for await (const chunk of createReadStream(file, {
    encoding: "utf8",
    start,
  }) as AsyncIterable<string>) {
    text += chunk;
  }
  // A tail usually starts partway through a line, so its first line is not trusted.
  for (const line of text
    .split("\n")
    .slice(start > 0 ? 1 : 0)
    .toReversed()) {
    const picked = line ? pick(line) : null;
    if (picked !== null) {
      return picked;
    }
  }
  return null;
}

/**
 * What `pick` gives for the last line of `file` it accepts, or null. Only the end of the file is
 * read, and a longer end once when no line in the first is accepted. A line still being written does
 * not parse, so it is passed over like any other line that `pick` refuses. `wanted` is asked before
 * each read, and reading stops once it says no.
 */
export async function lastInFile<T>(
  file: string,
  pick: (line: string) => T | null,
  {
    tailBytes = TAIL_BYTES,
    maxTailBytes = MAX_TAIL_BYTES,
    wanted = () => true,
  }: { tailBytes?: number; maxTailBytes?: number; wanted?: () => boolean } = {},
): Promise<T | null> {
  const { size } = await fs.stat(file);
  for (const reach of [tailBytes, maxTailBytes]) {
    if (!wanted()) {
      return null;
    }
    const start = Math.max(0, size - reach);
    // oxlint-disable-next-line no-await-in-loop -- the longer end is read only when the first fails
    const found = await lastFrom(file, start, pick);
    if (found !== null || start === 0) {
      return found;
    }
  }
  return null;
}

/**
 * Whether `cwd` is one of `folders` or inside one. A session can start in a subfolder, and Claude
 * Code's working directory follows the shell into one. `path.relative` ignores case on Windows only,
 * as the file system does.
 */
export function inFolders(folders: readonly string[], cwd: string): boolean {
  return folders.some((folder) => {
    const relative = path.relative(folder, cwd);
    return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
  });
}

/**
 * The latest of what `read` finds in `files` by the time it was recorded, or null. Never throws. Two
 * sessions can run at once, and a transcript can be written after its last record, so the newest
 * file need not hold the latest record. Files are read newest first, and reading stops at the first
 * one last written before the latest record found, since nothing in it or an older one can be later.
 * `wanted` is asked before each file is opened, and reading stops once it says no.
 */
export async function latestInFiles<T extends { at: Date }>(
  files: readonly string[],
  read: (file: string) => Promise<T | null>,
  wanted: () => boolean = () => true,
): Promise<T | null> {
  const dated = await Promise.all(
    files.map((file) =>
      fs.stat(file).then(
        (info) => ({ file, modified: info.mtimeMs }),
        // A file removed between listing and checking is skipped.
        () => null,
      ),
    ),
  );
  let best: T | null = null;
  for (const entry of dated
    .filter((candidate) => candidate !== null)
    .toSorted((left, right) => right.modified - left.modified)) {
    if ((best && entry.modified < best.at.getTime()) || !wanted()) {
      break;
    }
    // oxlint-disable-next-line no-await-in-loop -- each file decides whether the next is read
    const found = await read(entry.file).catch(() => null);
    if (found && (!best || found.at.getTime() > best.at.getTime())) {
      best = found;
    }
  }
  return best;
}

export async function forEachTranscriptLine(
  root: string,
  since: number,
  onLine: (line: string) => void,
): Promise<void> {
  const found = await transcriptFiles(root, [".jsonl"]);
  for (const file of await changedSince(found, since)) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- reading the tree in parallel would hold a stream open per session
      await forEachFileLine(file, onLine);
    } catch {
      // Session files are rewritten and removed while this runs; skip whatever went away.
    }
  }
}
