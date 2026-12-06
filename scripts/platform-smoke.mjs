import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const repositoryDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const nodeMinimum = [22, 19, 0];
const npmMinimum = [9, 6, 5];

function versionParts(value) {
  const match = value.trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1).map(Number) : null;
}

function isAtLeast(actual, minimum) {
  if (!actual) {
    return false;
  }
  for (let index = 0; index < minimum.length; index += 1) {
    if (actual[index] !== minimum[index]) {
      return actual[index] > minimum[index];
    }
  }
  return true;
}

function fail(message) {
  throw new Error(`Platform smoke failed: ${message}`);
}

const nodeVersion = versionParts(process.versions.node);
if (!isAtLeast(nodeVersion, nodeMinimum)) {
  fail(`Node.js 22.19.0 or newer is required; found ${process.versions.node}.`);
}

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const npmVersionResult = spawnSync(npmCommand, ["--version"], {
  cwd: repositoryDirectory,
  encoding: "utf8",
  shell: process.platform === "win32",
  windowsHide: true,
});
if (
  npmVersionResult.status !== 0 ||
  !isAtLeast(versionParts(npmVersionResult.stdout), npmMinimum)
) {
  fail(`npm 9.6.5 or newer is required; found ${npmVersionResult.stdout.trim() || "unknown"}.`);
}

const requiredFiles = [
  "dist/index.js",
  "dist/template-registry.js",
  "dist/templates/blog/README.md",
  "dist/templates/static/README.md",
  "dist/templates/api/README.md",
  "dist/templates/web/README.md",
  "dist/templates/docs/README.md",
  "dist/templates/cli/README.md",
];
for (const file of requiredFiles) {
  await stat(path.join(repositoryDirectory, file));
}

if (process.platform !== "win32") {
  const executable = await stat(path.join(repositoryDirectory, "dist/index.js"));
  if ((executable.mode & 0o111) === 0) {
    fail("dist/index.js is not executable.");
  }
}

const cliPath = path.join(repositoryDirectory, "dist", "index.js");
for (const args of [["--help"], ["templates"], ["start", "--help"]]) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd: repositoryDirectory,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    fail(`CLI command ${args.join(" ")} failed with exit code ${result.status}.`);
  }
}

const templates = spawnSync(process.execPath, [cliPath, "templates"], {
  cwd: repositoryDirectory,
  encoding: "utf8",
});
for (const name of ["blog", "static", "api", "web", "docs", "cli"]) {
  if (!new RegExp(`^${name}\\s+`, "m").test(templates.stdout)) {
    fail(`Template discovery did not list "${name}".`);
  }
}

const tempDirectory = await mkdtemp(path.join(os.tmpdir(), "whyi-platform-pack-"));
try {
  const pack = spawnSync(
    npmCommand,
    ["pack", "--json", "--ignore-scripts", "--pack-destination", tempDirectory],
    {
      cwd: repositoryDirectory,
      encoding: "utf8",
      shell: process.platform === "win32",
      windowsHide: true,
    },
  );
  if (pack.status !== 0) {
    fail(`npm pack failed: ${pack.stderr || pack.stdout}`);
  }
  const result = JSON.parse(pack.stdout)[0];
  const files = new Set(result.files.map((file) => file.path));
  for (const file of requiredFiles) {
    if (!files.has(file)) {
      fail(`npm package is missing ${file}.`);
    }
  }
  console.log(
    `Platform smoke passed: ${process.platform}/${process.arch}, Node ${process.versions.node}, npm ${npmVersionResult.stdout.trim()}`,
  );
} finally {
  await rm(tempDirectory, { recursive: true, force: true });
}
