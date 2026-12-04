import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const cliPath = path.resolve("dist/index.js");

test("start blog creates README.md", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "nested", "my-blog");

  try {
    const result = spawnSync(
      process.execPath,
      [cliPath, "start", "blog", targetDirectory],
      { encoding: "utf8" },
    );

    assert.equal(result.status, 0, result.stderr);
    assert.match(await readFile(path.join(targetDirectory, "README.md"), "utf8"), /^# my-blog/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog refuses a non-empty directory", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "my-blog");
  await mkdir(targetDirectory);
  await writeFile(path.join(targetDirectory, "KEEP.txt"), "keep");

  try {
    const result = spawnSync(
      process.execPath,
      [cliPath, "start", "blog", targetDirectory],
      { encoding: "utf8" },
    );

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Directory is not empty/);
    assert.equal(await readFile(path.join(targetDirectory, "KEEP.txt"), "utf8"), "keep");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});
