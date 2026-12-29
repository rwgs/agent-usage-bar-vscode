import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Package a build of a fork under a version of its own, so that two builds never share a version.
// VS Code names the folder of an installed extension after its version. With the version of the last
// release, a new build lands in the same folder, and a window that reloads keeps drawing with the
// old icon font from there: icons that are new in the font stay blank.
//
// The version is a prerelease of the next patch, numbered by the commits it holds. It ranks above the
// last release and below the next one. Only the packaged manifest gets it, because the version in
// package.json changes only through the release pull request.

if (execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim()) {
  throw new Error("Commit or stash your changes first: the version names a commit");
}
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const [major, minor, patch] = manifest.version.split(".").map(Number);
const commits = execFileSync("git", ["rev-list", "--count", "HEAD"], { encoding: "utf8" }).trim();
const version = `${major}.${minor}.${patch + 1}-custom.${commits}`;

execFileSync(
  process.execPath,
  [
    "node_modules/@vscode/vsce/vsce",
    "package",
    version,
    "--no-git-tag-version",
    "--no-update-package-json",
  ],
  { stdio: "inherit" },
);
