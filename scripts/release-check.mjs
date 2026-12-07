import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repositoryDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const packageJson = JSON.parse(
  await (await import("node:fs/promises")).readFile(
    path.join(repositoryDirectory, "package.json"),
    "utf8",
  ),
);

const requiredFiles = [
  "dist/index.js",
  "dist/template-registry.js",
  "dist/templates/blog/README.md",
  "dist/templates/static/README.md",
  "dist/templates/api/README.md",
  "dist/templates/web/README.md",
  "dist/templates/docs/README.md",
  "dist/templates/cli/README.md",
  "dist/templates/resume/README.md",
  "dist/templates/portfolio/README.md",
  "dist/templates/landing/README.md",
  "dist/templates/contact/README.md",
  "dist/templates/docs/README.md",
  "dist/templates/cli/README.md",
  "dist/templates/resume/README.md",
  "dist/templates/portfolio/README.md",
  "dist/templates/landing/README.md",
  "dist/templates/contact/README.md",
  "README.md",
  "LICENSE",
];

if (packageJson.name !== "whyi" || packageJson.bin?.whyi !== "./dist/index.js") {
  throw new Error("Release package metadata is missing the whyi executable.");
}
if (packageJson.engines?.node !== ">=22.23.4") {
  throw new Error("Release package Node.js requirement is not 22.23.4 or newer.");
}
if (packageJson.engines?.npm !== ">=9.6.5") {
  throw new Error("Release package npm requirement is not 9.6.5 or newer.");
}

for (const file of requiredFiles) {
  await stat(path.join(repositoryDirectory, file));
}

if (process.platform !== "win32") {
  const executable = await stat(path.join(repositoryDirectory, "dist/index.js"));
  if ((executable.mode & 0o111) === 0) {
    throw new Error("dist/index.js is not executable.");
  }
}

const destination = await mkdtemp(path.join(os.tmpdir(), "whyi-release-"));
try {
  const packed = spawnSync(
    "npm",
    ["pack", "--json", "--ignore-scripts", "--pack-destination", destination],
    {
      cwd: repositoryDirectory,
      encoding: "utf8",
    },
  );
  if (packed.status !== 0) {
    throw new Error(`npm pack failed: ${packed.stderr || packed.stdout}`);
  }

  const result = JSON.parse(packed.stdout)[0];
  const packedFiles = new Set(result.files.map((file) => file.path));
  for (const file of requiredFiles) {
    if (!packedFiles.has(file)) {
      throw new Error(`Release archive is missing ${file}.`);
    }
  }

  console.log(`Release check passed: ${result.filename}`);
  console.log(`Packed files: ${result.files.length}`);
} finally {
  await rm(destination, { recursive: true, force: true });
}
