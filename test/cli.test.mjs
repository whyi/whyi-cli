import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const cliPath = path.resolve("dist/index.js");

test("template registry exposes built-in blog, static, API, web, docs, and CLI templates", async () => {
  const { getTemplate, listTemplates } = await import(
    `../dist/template-registry.js?test=${Date.now()}`
  );

  assert.deepEqual(
    listTemplates().map((template) => template.name),
    ["blog", "static", "api", "web", "docs", "cli"],
  );

  const blog = getTemplate("blog");
  assert.ok(blog);
  assert.equal(blog.name, "blog");
  assert.deepEqual(blog.buildOutputs, [
    "dist/index.html",
    "dist/blog/index.html",
    "dist/blog/first-post/index.html",
  ]);
  assert.equal(blog.createFiles("Example", "example").length > 0, true);
  assert.equal(blog.directory, "templates/blog");
  assert.ok(blog.maintenance.length > 0);

  const staticTemplate = getTemplate("static");
  assert.ok(staticTemplate);
  assert.equal(staticTemplate.name, "static");
  assert.deepEqual(staticTemplate.buildOutputs, [
    "dist/index.html",
    "dist/about/index.html",
  ]);
  assert.equal(staticTemplate.directory, "templates/static");
  assert.ok(staticTemplate.maintenance.length > 0);
  const apiTemplate = getTemplate("api");
  assert.ok(apiTemplate);
  assert.equal(apiTemplate.name, "api");
  assert.deepEqual(apiTemplate.buildOutputs, ["dist/server.mjs"]);
  const webTemplate = getTemplate("web");
  assert.ok(webTemplate);
  assert.equal(webTemplate.name, "web");
  assert.deepEqual(webTemplate.buildOutputs, ["dist/index.html"]);
  const docsTemplate = getTemplate("docs");
  assert.ok(docsTemplate);
  assert.equal(docsTemplate.name, "docs");
  assert.deepEqual(docsTemplate.buildOutputs, [
    "dist/index.html",
    "dist/guides/getting-started/index.html",
  ]);
  const cliTemplate = getTemplate("cli");
  assert.ok(cliTemplate);
  assert.equal(cliTemplate.name, "cli");
  assert.deepEqual(cliTemplate.buildOutputs, ["dist/cli.mjs"]);
});

test("stable extension API export is packaged and discoverable", async () => {
  const packageJson = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(packageJson.exports["./extension-api"], "./dist/extension-api.js");

  const extensionApi = await import(
    `../dist/extension-api.js?test=${Date.now()}`
  );
  assert.equal(typeof extensionApi.loadLocalRecipes, "function");
  assert.equal(extensionApi.PARTIAL_STATE_FILE, ".whyi-partial.json");
});

test("package metadata and packed files expose an installable whyi command", async () => {
  const packageJson = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(packageJson.private, undefined);
  assert.equal(packageJson.bin.whyi, "./dist/index.js");
  assert.equal(packageJson.engines.node, ">=22.19.0");
  assert.ok(packageJson.files.includes("dist"));
  assert.ok(packageJson.files.includes("templates"));

  const executable = await stat("dist/index.js");
  assert.equal(executable.mode & 0o111, 0o111);

  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-pack-"));
  try {
    const packed = spawnSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--pack-destination", tempDirectory],
      { cwd: path.resolve("."), encoding: "utf8" },
    );
    assert.equal(packed.status, 0, packed.stderr);
    const result = JSON.parse(packed.stdout)[0];
    const packedFiles = new Set(result.files.map((file) => file.path));
    assert.ok(packedFiles.has("dist/index.js"));
    assert.ok(packedFiles.has("dist/templates/blog/README.md"));
    assert.ok(packedFiles.has("dist/templates/blog/package.json"));
    assert.ok(packedFiles.has("dist/templates/static/README.md"));
    assert.ok(packedFiles.has("dist/templates/static/package.json"));
    assert.ok(packedFiles.has("dist/templates/api/README.md"));
    assert.ok(packedFiles.has("dist/templates/api/package.json"));
    assert.ok(packedFiles.has("dist/templates/web/README.md"));
    assert.ok(packedFiles.has("dist/templates/web/package.json"));
    assert.ok(packedFiles.has("dist/templates/docs/README.md"));
    assert.ok(packedFiles.has("dist/templates/docs/package.json"));
    assert.ok(packedFiles.has("dist/templates/cli/README.md"));
    assert.ok(packedFiles.has("dist/templates/cli/package.json"));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("built-in blog template files provide README and package substitution", async () => {
  const { readFile } = await import("node:fs/promises");
  const readmeTemplate = await readFile("templates/blog/README.md", "utf8");
  const packageTemplate = await readFile("templates/blog/package.json", "utf8");

  assert.match(readmeTemplate, /{{PROJECT_NAME}}/);
  assert.match(packageTemplate, /{{PACKAGE_NAME}}/);

  const { getTemplate } = await import(
    `../dist/template-registry.js?test=${Date.now()}`
  );
  const blog = getTemplate("blog");
  assert.ok(blog);

  const files = blog.createFiles("My <Blog>", "my-blog");
  const readme = files.find((file) => file.path === "README.md");
  const pkg = files.find((file) => file.path === "package.json");
  assert.ok(readme);
  assert.ok(pkg);
  assert.match(readme.contents, /^# My <Blog>/);
  assert.equal(JSON.parse(pkg.contents).name, "my-blog");
});

test("start blog creates, installs, and validates a complete Astro project", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "nested", "my-blog");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const result = runCli(["start", "blog", targetDirectory], fakeNpm.env);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Plan: Create and validate an Astro blog/);
    assert.match(result.stdout, /Install dependencies with npm/);
    assert.match(result.stdout, /Created and validated/);
    assert.match(result.stdout, /npm run dev/);

    const packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(packageJson.name, "my-blog");
    assert.equal(packageJson.scripts.build, "astro build");
    assert.deepEqual(packageJson.engines, {
      node: ">=22.19.0",
      npm: ">=9.6.5",
    });

    assert.equal(packageJson.dependencies.astro, "^5.13.5");
    assert.match(
      await readFile(path.join(targetDirectory, "src/pages/blog/first-post.astro"), "utf8"),
      /A beginning, not a blank page/,
    );

    const calls = (await readFile(fakeNpm.callsPath, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(calls, [
      ["--version"],
      ["install", "--no-audit", "--no-fund"],
      ["run", "build"],
    ]);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start static creates, installs, and validates a complete static site", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "nested", "my-site");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const result = runCli(["start", "static", targetDirectory], fakeNpm.env);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Create and validate a static Astro site/);
    assert.match(result.stdout, /Verify generated static pages/);
    assert.match(result.stdout, /Created and validated/);

    const packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(packageJson.name, "my-site");
    assert.equal(packageJson.scripts.build, "astro build");

    const readme = await readFile(path.join(targetDirectory, "README.md"), "utf8");
    assert.match(readme, /^# my-site/);
    assert.match(
      await readFile(path.join(targetDirectory, "src/pages/about.astro"), "utf8"),
      /Built simply/,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start api creates, installs, builds, and validates a native Node API", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "nested", "my-api");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const result = runCli(["start", "api", targetDirectory], fakeNpm.env);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Native Node.js API build/);
    assert.match(result.stdout, /Verify generated api project/);
    assert.match(result.stdout, /Created and validated/);

    const packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(packageJson.name, "my-api");
    assert.equal(packageJson.scripts.start, "node dist/server.mjs");
    assert.equal(packageJson.scripts.test, "node --test");
    assert.match(
      await readFile(path.join(targetDirectory, "src/server.mjs"), "utf8"),
      /\/health/,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("init creates a template project through the same launch engine", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-init-"));
  const targetDirectory = path.join(tempDirectory, "my-docs");
  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const result = runCli(
      ["init", "docs", targetDirectory, "--name", "Developer Guide"],
      fakeNpm.env,
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Astro documentation build/);
    assert.match(result.stdout, /Created and validated/);
    assert.equal(
      JSON.parse(await readFile(path.join(targetDirectory, "package.json"), "utf8")).name,
      "developer-guide",
    );
    assert.match(
      await readFile(path.join(targetDirectory, "README.md"), "utf8"),
      /^# Developer Guide/,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("init interactive prompts show a plan and require confirmation", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-init-interactive-"));
  const targetDirectory = path.join(tempDirectory, "interactive-docs");
  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const cancelled = runCli(
      ["init", "--interactive"],
      fakeNpm.env,
      tempDirectory,
      `docs\n${targetDirectory}\nno\n`,
    );
    assert.equal(cancelled.status, 7);
    assert.match(cancelled.stdout, /Available templates:/);
    assert.match(cancelled.stdout, /Plan:/);
    assert.match(cancelled.stdout, /Launch cancelled/);
    await assert.rejects(readFile(path.join(targetDirectory, "package.json"), "utf8"));

    const launched = runCli(
      ["init", "--interactive"],
      fakeNpm.env,
      tempDirectory,
      `docs\n${targetDirectory}\nyes\n`,
    );
    assert.equal(launched.status, 0, launched.stderr);
    assert.match(launched.stdout, /Plan:/);
    assert.match(launched.stdout, /Created and validated/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("init interactive and json modes are mutually exclusive", () => {
  const conflict = runCli([
    "init", "docs", "./docs",
    "--interactive", "--json", "--dry-run",
  ]);
  assert.equal(conflict.status, 2);
  assert.match(conflict.stderr, /cannot be combined/);
});

test("init with no arguments uses configured defaults safely", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-init-default-"));
  const targetDirectory = path.join(tempDirectory, "configured-docs");
  try {
    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({
        defaultTemplate: "docs",
        targetDirectory,
      }),
    );
    const explained = runCli(["init"], process.env, tempDirectory);
    assert.equal(explained.status, 2);
    assert.match(explained.stdout, /Default init plan: docs/);
    assert.match(explained.stdout, /--dry-run/);

    const dryRun = runCli(
      ["init", "--dry-run", "--json"],
      process.env,
      tempDirectory,
    );
    assert.equal(dryRun.status, 0, dryRun.stderr);
    const plan = JSON.parse(dryRun.stdout);
    assert.equal(plan.template, "docs");
    assert.equal(plan.targetDirectory, targetDirectory);
    assert.equal(plan.dryRun, true);
  } finally {
    await rm(tempDirectory, { recursive: true, force:  true });
  }
});

test("init rejects unknown templates and supports dry-run", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-init-dry-"));
  const targetDirectory = path.join(tempDirectory, "preview");
  try {
    const unknown = runCli(["init", "unknown", targetDirectory]);
    assert.equal(unknown.status, 2, unknown.stderr);
    assert.match(unknown.stderr, /Unknown template/);
    const invalidName = runCli(
      ["init", "blog", targetDirectory, "--name", "Bad\nName"],
    );
    assert.equal(invalidName.status, 2, invalidName.stderr);
    assert.match(invalidName.stderr, /Project name must be/);
    const dryRun = runCli(["init", "static", targetDirectory, "--dry-run"]);
    assert.equal(dryRun.status, 0, dryRun.stderr);
    assert.match(dryRun.stdout, /Dry run: no files or dependencies were changed/);
    const jsonDryRun = runCli([
      "init", "docs", targetDirectory,
      "--dry-run", "--json", "--name", "Developer Guide",
    ]);
    assert.equal(jsonDryRun.status, 0, jsonDryRun.stderr);
    const plan = JSON.parse(jsonDryRun.stdout);
    assert.equal(plan.dryRun, true);
    assert.equal(plan.template, "docs");
    assert.equal(plan.projectName, "Developer Guide");
    assert.equal(plan.packageName, "developer-guide");
    assert.deepEqual(plan.buildOutputs, [
      "dist/index.html",
      "dist/guides/getting-started/index.html",
    ]);
    await assert.rejects(readFile(path.join(targetDirectory, "package.json"), "utf8"));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start dry-run shows the launch plan without changing the target", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-dry-run-"));
  const targetDirectory = path.join(tempDirectory, "preview-blog");

  try {
    const result = runCli(["start", "blog", targetDirectory, "--dry-run"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Plan: Create and validate an Astro blog/);
    assert.match(result.stdout, /Dry run: no files or dependencies were changed/);
    await assert.rejects(readFile(path.join(targetDirectory, "package.json"), "utf8"));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start cli creates, installs, builds, and validates a native CLI", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-cli-template-"));
  const targetDirectory = path.join(tempDirectory, "nested", "my-cli");
  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const result = runCli(["start", "cli", targetDirectory], fakeNpm.env);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Native Node\.js CLI build/);
    assert.match(result.stdout, /Created and validated/);
    const packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(packageJson.name, "my-cli");
    assert.equal(packageJson.scripts.start, "node dist/cli.mjs");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start docs creates, installs, builds, and validates a documentation site", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-docs-"));
  const targetDirectory = path.join(tempDirectory, "nested", "my-docs");
  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const result = runCli(["start", "docs", targetDirectory], fakeNpm.env);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Astro documentation build/);
    assert.match(result.stdout, /Verify generated docs project/);
    assert.match(result.stdout, /Created and validated/);
    const packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(packageJson.name, "my-docs");
    assert.equal(packageJson.scripts.build, "astro build");
    assert.match(
      await readFile(path.join(targetDirectory, "src/pages/index.astro"), "utf8"),
      /my-docs documentation/,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start web creates, installs, builds, and validates a Vite application", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "nested", "my-web");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const result = runCli(["start", "web", targetDirectory], fakeNpm.env);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Vite production build/);
    assert.match(result.stdout, /Verify generated web project/);
    assert.match(result.stdout, /Created and validated/);

    const packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(packageJson.name, "my-web");
    assert.equal(packageJson.scripts.build, "vite build");
    assert.equal(packageJson.devDependencies.vite, "^7.1.5");
    assert.match(
      await readFile(path.join(targetDirectory, "src/main.js"), "utf8"),
      /addEventListener/,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog refuses a non-empty directory without modifying it", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "my-blog");
  await mkdir(targetDirectory);
  await writeFile(path.join(targetDirectory, "KEEP.txt"), "keep");

  try {
    const result = runCli(["start", "blog", targetDirectory]);

    assert.equal(result.status, 4);
    assert.match(result.stderr, /Directory is not empty/);
    assert.equal(await readFile(path.join(targetDirectory, "KEEP.txt"), "utf8"), "keep");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog refuses a file target without modifying it", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetFile = path.join(tempDirectory, "not-a-directory");
  await writeFile(targetFile, "keep");

  try {
    const result = runCli(["start", "blog", targetFile]);

    assert.equal(result.status, 4);
    assert.match(result.stderr, /Target is not a directory/);
    assert.equal(await readFile(targetFile, "utf8"), "keep");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog reports a missing npm prerequisite without creating files", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const emptyPath = path.join(tempDirectory, "empty-path");
  const targetDirectory = path.join(tempDirectory, "my-blog");
  await mkdir(emptyPath);

  try {
    const result = runCli(["start", "blog", targetDirectory], {
      PATH: emptyPath,
    });

    assert.equal(result.status, 3);
    assert.match(result.stderr, /npm 9\.6\.5 or newer/);
    await assert.rejects(readFile(path.join(targetDirectory, "package.json")));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog rejects an outdated npm version before creating files", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "my-blog");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory, {
      WHYI_TEST_NPM_VERSION: "9.2.0",
    });
    const result = runCli(["start", "blog", targetDirectory], fakeNpm.env);

    assert.equal(result.status, 3);
    assert.match(result.stderr, /npm 9\.6\.5 or newer/);
    await assert.rejects(readFile(path.join(targetDirectory, "package.json")));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog reports a failed native build and retains the project for recovery", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "my-blog");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory, {
      WHYI_TEST_FAIL_BUILD: "1",
    });
    const result = runCli(["start", "blog", targetDirectory], fakeNpm.env);

    assert.equal(result.status, 5);
    assert.match(result.stderr, /Astro production build failed/);
    assert.equal(
      JSON.parse(await readFile(path.join(targetDirectory, "package.json"), "utf8")).name,
      "my-blog",
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog recognizes partial project state and refuses to overwrite it", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "my-blog");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory, {
      WHYI_TEST_FAIL_BUILD: "1",
    });
    const first = runCli(["start", "blog", targetDirectory], fakeNpm.env);
    assert.equal(first.status, 5);

    const retry = runCli(["start", "blog", targetDirectory], fakeNpm.env);
    assert.equal(retry.status, 4);
    assert.match(retry.stderr, /Partial project state was detected \(build\)/);
    assert.match(retry.stderr, /\.whyi-partial\.json/);
    const status = runCli(["status", targetDirectory], fakeNpm.env);
    assert.equal(status.status, 0, status.stderr);
    assert.match(status.stdout, /Partial launch: blog/);
    assert.match(status.stdout, /Partial phase: build/);
    assert.match(status.stdout, /Recovery:/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("start blog reports failed output validation with its dedicated exit code", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-"));
  const targetDirectory = path.join(tempDirectory, "my-blog");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory, {
      WHYI_TEST_SKIP_BUILD_OUTPUT: "1",
    });
    const result = runCli(["start", "blog", targetDirectory], fakeNpm.env);

    assert.equal(result.status, 6);
    assert.match(result.stderr, /expected dist\/index\.html was not generated/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("CLI help and invalid usage have stable exit codes", () => {
  const help = runCli(["start", "blog", "--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Node\.js 22\.19\+/);
  assert.match(help.stdout, /target must be empty or not exist/i);

  const missingArgument = runCli(["start", "blog"]);
  assert.equal(missingArgument.status, 2);
  assert.match(missingArgument.stderr, /required argument/);
});

test("check-target reports missing, empty, conflict, and partial states", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-check-target-"));
  try {
    const missing = path.join(tempDirectory, "missing");
    const missingResult = runCli(["check-target", missing, "--json"]);
    assert.equal(missingResult.status, 0, missingResult.stderr);
    assert.equal(JSON.parse(missingResult.stdout).state, "missing");

    const empty = path.join(tempDirectory, "empty");
    await mkdir(empty);
    const emptyResult = runCli(["check-target", empty]);
    assert.equal(emptyResult.status, 0, emptyResult.stderr);
    assert.match(emptyResult.stdout, /Target state: empty/);
    assert.match(emptyResult.stdout, /Usable: yes/);

    const conflict = path.join(tempDirectory, "conflict.txt");
    await writeFile(conflict, "keep");
    const conflictResult = runCli(["check-target", conflict, "--json"]);
    assert.equal(conflictResult.status, 4, conflictResult.stderr);
    assert.equal(JSON.parse(conflictResult.stdout).state, "conflict");

    const partial = path.join(tempDirectory, "partial");
    await mkdir(partial);
    await writeFile(
      path.join(partial, ".whyi-partial.json"),
      JSON.stringify({ template: "docs", phase: "build" }),
    );
    const partialResult = runCli(["check-target", partial, "--json"]);
    assert.equal(partialResult.status, 4, partialResult.stderr);
    assert.equal(JSON.parse(partialResult.stdout).state, "partial");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("single template details are available as text and JSON", () => {
  const text = runCli(["template", "docs"]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /Name: docs/);
  assert.match(text.stdout, /Node\.js minimum: 22\.19\.0/);
  assert.match(text.stdout, /npm minimum: 9\.6\.5/);
  assert.match(text.stdout, /dist\/guides\/getting-started\/index\.html/);

  const json = runCli(["template", "docs", "--json"]);
  assert.equal(json.status, 0, json.stderr);
  const details = JSON.parse(json.stdout);
  assert.equal(details.name, "docs");
  assert.equal(details.directory, "templates/docs");
  assert.deepEqual(details.nextSteps, ["npm run dev"]);

  const checked = runCli(["template", "docs", "--check", "--json"]);
  assert.equal(checked.status, 0, checked.stderr);
  const readiness = JSON.parse(checked.stdout);
  assert.equal(readiness.name, "docs");
  assert.equal(readiness.ready, true);
  assert.equal(readiness.node.valid, true);
  assert.equal(readiness.npm.valid, true);

  const unknown = runCli(["template", "unknown"]);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown template/);
});

test("template discovery is available in help and a dedicated command", () => {
  const startHelp = runCli(["start", "--help"]);
  assert.equal(startHelp.status, 0);
  assert.match(startHelp.stdout, /Built-in project types:/);
  assert.match(startHelp.stdout, /blog\s+Create and validate a static Astro blog/);
  assert.match(startHelp.stdout, /static\s+Create and validate a static Astro site/);
  assert.match(startHelp.stdout, /api\s+Create and validate a native Node\.js API/);
  assert.match(startHelp.stdout, /web\s+Create and validate a Vite web application/);
  assert.match(startHelp.stdout, /docs\s+Create and validate a static documentation site/);
  assert.match(startHelp.stdout, /cli\s+Create and validate a native Node\.js CLI/);

  const templates = runCli(["templates"]);
  assert.equal(templates.status, 0);
  assert.match(templates.stdout, /^blog\s+Create and validate a static Astro blog/m);
  assert.match(templates.stdout, /^static\s+Create and validate a static Astro site/m);
  assert.match(templates.stdout, /^api\s+Create and validate a native Node\.js API/m);
  assert.match(templates.stdout, /^web\s+Create and validate a Vite web application/m);
  assert.match(templates.stdout, /^docs\s+Create and validate a static documentation site/m);
  assert.match(templates.stdout, /^cli\s+Create and validate a native Node\.js CLI/m);

  const json = runCli(["templates", "--json"]);
  assert.equal(json.status, 0, json.stderr);
  const metadata = JSON.parse(json.stdout);
  assert.deepEqual(
    metadata.map((template) => template.name),
    ["blog", "static", "api", "web", "docs", "cli"],
  );
  const docs = metadata.find((template) => template.name === "docs");
  assert.equal(docs.directory, "templates/docs");
  assert.deepEqual(docs.buildOutputs, [
    "dist/index.html",
    "dist/guides/getting-started/index.html",
  ]);
  assert.deepEqual(docs.nextSteps, ["npm run dev"]);

  const checked = runCli(["templates", "--check", "--json"]);
  assert.equal(checked.status, 0, checked.stderr);
  const readiness = JSON.parse(checked.stdout);
  assert.equal(readiness.ready, true);
  assert.equal(readiness.templates.length, 6);
  assert.equal(
    readiness.templates.every((template) => template.ready),
    true,
  );

  const unknownTemplate = runCli(["start", "unknown", "project"]);
  assert.equal(unknownTemplate.status, 2);
});

test("source registry import rejects unsigned entries when required", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-import-policy-"));
  try {
    const snapshotPath = path.join(tempDirectory, "sources.snapshot.json");
    await writeFile(
      snapshotPath,
      JSON.stringify({
        version: 1,
        sources: [{
          name: "unsigned",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: false,
        }],
      }),
    );
    const imported = runCli(
      ["source", "registry", "import", snapshotPath, "--require-signed"],
      process.env,
      tempDirectory,
    );
    assert.equal(imported.status, 6);
    assert.match(imported.stderr, /not signed/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry import validates snapshots and refuses overwrite", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-import-"));
  try {
    const snapshotPath = path.join(tempDirectory, "sources.snapshot.json");
    await writeFile(
      snapshotPath,
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
          recipeName: "web",
          recipeName: "web",
          recipeName: "web",
          recipeName: "web",
        }],
      }),
    );
    const imported = runCli(
      ["source", "registry", "import", snapshotPath],
      process.env,
      tempDirectory,
    );
    assert.equal(imported.status, 0, imported.stderr);
    assert.match(imported.stdout, /Imported 1 remote source/);

    const refused = runCli(
      ["source", "registry", "import", snapshotPath],
      process.env,
      tempDirectory,
    );
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /Re-run with --merge/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry lock writes and verifies reproducible snapshots", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-lock-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
        }],
      }),
    );

    const written = runCli(
      ["source", "registry", "lock", "--write"],
      process.env,
      tempDirectory,
    );
    assert.equal(written.status, 0, written.stderr);
    assert.match(written.stdout, /Wrote source registry lock/);

    const verified = runCli(
      ["source", "registry", "lock", "sources.lock.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /lock verified/);

    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [],
      }),
    );
    const changed = runCli(
      ["source", "registry", "lock", "sources.lock.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(changed.status, 4);
    assert.match(changed.stderr, /differs from the lock/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry export produces a shareable JSON snapshot", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-export-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
        }],
      }),
    );
    const exported = runCli(
      ["source", "registry", "export"],
      process.env,
      tempDirectory,
    );
    assert.equal(exported.status, 0, exported.stderr);
    const snapshot = JSON.parse(exported.stdout);
    assert.equal(snapshot.version, 1);
    assert.equal(snapshot.sources[0].name, "trusted");
    assert.equal(snapshot.sources[0].signed, true);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry audit reports trust and policy violations", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-audit-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: { requireSignedRemoteSources: true },
      }),
    );
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "unsigned",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: false,
        }],
      }),
    );
    const audit = runCli(
      ["source", "registry", "audit", "--json"],
      process.env,
      tempDirectory,
    );
    assert.equal(audit.status, 2);
    const parsed = JSON.parse(audit.stdout);
    assert.equal(parsed.requireSignedRemoteSources, true);
    assert.deepEqual(parsed.violations, ["unsigned:unsigned"]);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry resolve enforces required source lock", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-resolve-lock-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: { sourceLockFile: "sources.lock.json" },
      }),
    );
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
        }],
      }),
    );
    await writeFile(
      path.join(tempDirectory, "sources.lock.json"),
      JSON.stringify({
        version: 1,
        sha256: "0".repeat(64),
        snapshot: { version: 1, sources: [] },
      }),
    );
    const resolved = runCli(
      ["source", "registry", "resolve", "trusted"],
      process.env,
      tempDirectory,
    );
    assert.equal(resolved.status, 4);
    assert.match(resolved.stderr, /differs from required lock/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry launch produces a lock-safe dry-run plan", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-launch-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
          recipeName: "web",
        }],
      }),
    );
    const refused = runCli(
      ["source", "registry", "launch", "trusted"],
      process.env,
      tempDirectory,
    );
    assert.equal(refused.status, 2);

    const planned = runCli(
      ["source", "registry", "launch", "trusted", "--dry-run"],
      process.env,
      tempDirectory,
    );
    assert.equal(planned.status, 0, planned.stderr);
    assert.match(planned.stdout, /Remote launch plan: trusted/);
    assert.match(planned.stdout, /no files or dependencies were changed/);

    const jsonPlan = runCli(
      ["source", "registry", "launch", "trusted", "project-output", "--plan-json"],
      process.env,
      tempDirectory,
    );
    assert.equal(jsonPlan.status, 0, jsonPlan.stderr);
    const plan = JSON.parse(jsonPlan.stdout);
    assert.equal(plan.source, "trusted");
    assert.equal(plan.recipeName, "web");
    assert.match(plan.fingerprint, /^[a-f0-9]{64}$/);
    assert.equal(plan.targetDirectory, path.join(tempDirectory, "project-output"));
    assert.equal(plan.targetState, "missing");
    assert.equal(plan.dryRun, true);
    assert.equal(plan.mutation, false);
    const saved = runCli(
      ["source", "registry", "launch", "trusted", "project-output", "--save-plan", "launch-plan.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(saved.status, 0, saved.stderr);
    assert.match(saved.stdout, /Saved source launch plan/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source launch plan bundle rejects invalid plan entries", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-plan-bundle-entry-"));
  try {
    const bundlePath = path.join(tempDirectory, "plans.bundle.json");
    await writeFile(
      bundlePath,
      JSON.stringify({
        version: 1,
        sha256: "0".repeat(64),
        plans: [{ file: "left.json", fingerprint: "short" }],
      }),
    );
    const verified = runCli(
      ["source", "registry", "verify-bundle", bundlePath],
      process.env,
      tempDirectory,
    );
    assert.equal(verified.status, 6);
    assert.match(verified.stderr, /64-character fingerprint/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source launch plan bundle verification detects mismatch", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-plan-bundle-verify-"));
  try {
    const bundlePath = path.join(tempDirectory, "plans.bundle.json");
    const leftPath = path.join(tempDirectory, "left.json");
    const plan = {
      source: "trusted",
      recipeName: "web",
      targetDirectory: "/tmp/project",
      targetState: "missing",
      publisher: "Example",
      url: "https://example.com/recipe.json",
      sha256: "a".repeat(64),
      signed: true,
    };
    const { createHash } = await import("node:crypto");
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(plan))
      .digest("hex");
    await writeFile(leftPath, JSON.stringify({ ...plan, fingerprint }));
    await writeFile(
      bundlePath,
      JSON.stringify({
        version: 1,
        sha256: "0".repeat(64),
        plans: [{ file: "left.json", fingerprint }],
      }),
    );
    const mismatch = runCli(
      ["source", "registry", "verify-bundle", bundlePath],
      process.env,
      tempDirectory,
    );
    assert.equal(mismatch.status, 6);
    assert.match(mismatch.stderr, /bundle checksum mismatch/i);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source launch plan bundle creates checksum manifest", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-plan-bundle-"));
  try {
    const plan = {
      source: "trusted",
      fingerprint: "a".repeat(64),
    };
    const left = path.join(tempDirectory, "left.json");
    const right = path.join(tempDirectory, "right.json");
    await writeFile(left, JSON.stringify(plan));
    await writeFile(right, JSON.stringify({ ...plan, targetState: "missing" }));
    const bundle = path.join(tempDirectory, "plans.bundle.json");
    const result = runCli(
      ["source", "registry", "bundle-plans", left, right, "--output", bundle],
      process.env,
      tempDirectory,
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Saved launch plan bundle/);
    const parsed = JSON.parse(await readFile(bundle, "utf8"));
    assert.equal(parsed.version, 1);
    assert.equal(parsed.plans.length, 2);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source launch plans compare by verified fingerprint", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-plan-compare-"));
  try {
    const left = path.join(tempDirectory, "left.json");
    const right = path.join(tempDirectory, "right.json");
    const plan = {
      source: "trusted",
      recipeName: "web",
      targetDirectory: "/tmp/project",
      targetState: "missing",
      publisher: "Example",
      url: "https://example.com/recipe.json",
      sha256: "a".repeat(64),
      signed: true,
    };
    const fingerprint = await import("node:crypto").then(({ createHash }) =>
      createHash("sha256").update(JSON.stringify(plan)).digest("hex"),
    );
    await writeFile(left, JSON.stringify({ ...plan, fingerprint }));
    await writeFile(right, JSON.stringify({ ...plan, fingerprint }));

    const same = runCli(
      ["source", "registry", "compare-plans", left, right],
      process.env,
      tempDirectory,
    );
    assert.equal(same.status, 0, same.stderr);
    assert.match(same.stdout, /Source launch plans match/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source launch fingerprint rejects tampered plan JSON", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-fingerprint-tamper-"));
  try {
    const planPath = path.join(tempDirectory, "launch-plan.json");
    await writeFile(
      planPath,
      JSON.stringify({
        source: "trusted",
        recipeName: "web",
        targetDirectory: "/tmp/project",
        targetState: "missing",
        publisher: "Example",
        url: "https://example.com/recipe.json",
        sha256: "a".repeat(64),
        signed: true,
        fingerprint: "0".repeat(64),
      }),
    );
    const verified = runCli(
      ["source", "registry", "verify-fingerprint", planPath],
      process.env,
      tempDirectory,
    );
    assert.equal(verified.status, 6);
    assert.match(verified.stderr, /fingerprint mismatch/i);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source launch fingerprint verifies plan JSON", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-fingerprint-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
          recipeName: "web",
        }],
      }),
    );
    const planned = runCli(
      ["source", "registry", "launch", "trusted", "project-output", "--plan-json"],
      process.env,
      tempDirectory,
    );
    assert.equal(planned.status, 0, planned.stderr);
    const planPath = path.join(tempDirectory, "launch-plan.json");
    await writeFile(planPath, planned.stdout);

    const verified = runCli(
      ["source", "registry", "verify-fingerprint", planPath],
      process.env,
      tempDirectory,
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /fingerprint verified/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry resolve reports registered provenance", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-resolve-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
        }],
      }),
    );
    const resolved = runCli(
      ["source", "registry", "resolve", "trusted"],
      process.env,
      tempDirectory,
    );
    assert.equal(resolved.status, 0, resolved.stderr);
    assert.match(resolved.stdout, /Resolved source: trusted/);
    assert.match(resolved.stdout, /Signed: yes/);

    const missing = runCli(
      ["source", "registry", "resolve", "unknown"],
      process.env,
      tempDirectory,
    );
    assert.equal(missing.status, 4);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry prune preview identifies unavailable sources read-only", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-prune-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "missing",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: false,
          manifestPath: "missing-provenance.json",
        }],
      }),
    );

    const refused = runCli(
      ["source", "registry", "prune"],
      process.env,
      tempDirectory,
    );
    assert.equal(refused.status, 2);

    const preview = runCli(
      ["source", "registry", "prune", "--dry-run"],
      process.env,
      tempDirectory,
    );
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /missing: unavailable provenance manifest/);
    assert.match(preview.stdout, /no registry entries changed/);

    const registry = JSON.parse(
      await readFile(path.join(tempDirectory, ".whyi", "sources.json"), "utf8"),
    );
    assert.equal(registry.sources.length, 1);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry refresh preview reports missing manifests without updating", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-refresh-"));
  try {
    const {
      addSourceRegistryEntry,
      refreshSourceRegistry,
    } = await import(
      `../dist/source-registry.js?test=${Date.now()}`
    );
    await addSourceRegistryEntry(
      {
        name: "trusted",
        sourceUrl: "https://example.com/recipe.json",
        sha256: "a".repeat(64),
        publisher: "Example",
        signed: false,
        manifestPath: "missing-provenance.json",
      },
      tempDirectory,
    );
    const results = await refreshSourceRegistry(tempDirectory);
    assert.equal(results[0].status, "missing-manifest");

    const refused = runCli(
      ["source", "registry", "refresh"],
      process.env,
      tempDirectory,
    );
    assert.equal(refused.status, 2);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("source registry validates entries and removes registered names", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-registry-"));
  try {
    const {
      addSourceRegistryEntry,
      readSourceRegistry,
      removeSourceRegistryEntry,
      SourceRegistryError,
    } = await import(
      `../dist/source-registry.js?test=${Date.now()}`
    );

    await addSourceRegistryEntry(
      {
        name: "trusted",
        sourceUrl: "https://example.com/recipe.json",
        sha256: "a".repeat(64),
        publisher: "Example",
        signed: false,
      },
      tempDirectory,
    );
    assert.equal((await readSourceRegistry(tempDirectory)).sources.length, 1);

    await assert.rejects(
      addSourceRegistryEntry(
        {
          name: "trusted",
          sourceUrl: "https://example.com/other.json",
          sha256: "b".repeat(64),
          publisher: "Example",
          signed: false,
        },
        tempDirectory,
      ),
      SourceRegistryError,
    );
    assert.equal(await removeSourceRegistryEntry("trusted", tempDirectory), true);
    assert.equal((await readSourceRegistry(tempDirectory)).sources.length, 0);

    await assert.rejects(
      addSourceRegistryEntry(
        {
          name: "insecure",
          sourceUrl: "http://example.com/recipe.json",
          sha256: "c".repeat(64),
          publisher: "Example",
          signed: false,
        },
        tempDirectory,
      ),
      /must use HTTPS/,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("remote source verification rejects insecure URLs and invalid digests", async () => {
  const { verifyRemoteSource } = await import(
    `../dist/remote-source.js?test=${Date.now()}`
  );

  await assert.rejects(
    verifyRemoteSource("http://example.com/recipe.json", "a".repeat(64)),
    /must use HTTPS/,
  );
  await assert.rejects(
    verifyRemoteSource("https://example.com/recipe.json", "short"),
    /64 hexadecimal/,
  );
});

test("provenance manifest validates compatibility before remote retrieval", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-provenance-"));
  const manifestPath = path.join(tempDirectory, "provenance.json");
  try {
    await writeFile(
      manifestPath,
      JSON.stringify({
        version: 1,
        sourceUrl: "https://example.com/recipe.json",
        sha256: "a".repeat(64),
        publisher: "Example",
        compatibility: { cliMajor: 1 },
      }),
    );
    const { verifyRemoteProvenance } = await import(
      `../dist/remote-source.js?test=${Date.now()}`
    );
    await assert.rejects(
      verifyRemoteProvenance(manifestPath, 100),
      /not supported/,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("doctor reports environment, templates, build, and configuration", async () => {
  const doctor = runCli(["doctor"]);
  assert.equal(doctor.status, 0, doctor.stderr);
  assert.match(doctor.stdout, /PASS Node\.js/);
  assert.match(doctor.stdout, /PASS npm/);
  assert.match(doctor.stdout, /PASS templates blog, static, api, web, docs, cli/);
  assert.match(doctor.stdout, /PASS CLI build dist\/index\.js/);
  assert.match(doctor.stdout, /PASS configuration/);

  const doctorJson = runCli(["doctor", "--json"]);
  assert.equal(doctorJson.status, 0, doctorJson.stderr);
  const diagnostics = JSON.parse(doctorJson.stdout);
  assert.equal(diagnostics.ok, true);
  assert.equal(diagnostics.node.valid, true);
  assert.equal(diagnostics.npm.valid, true);
  assert.deepEqual(
    diagnostics.templates.names,
    ["blog", "static", "api", "web", "docs", "cli"],
  );
  assert.equal(diagnostics.cliBuild.valid, true);
  assert.equal(diagnostics.configuration.valid, true);

  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-doctor-"));
  try {
    await writeFile(path.join(tempDirectory, ".whyi.json"), "{invalid");
    const invalid = runCli(["doctor"], process.env, tempDirectory);
    assert.equal(invalid.status, 3);
    assert.match(invalid.stdout, /FAIL configuration/);
    const invalidJson = runCli(["doctor", "--json"], process.env, tempDirectory);
    assert.equal(invalidJson.status, 3);
    const invalidDiagnostics = JSON.parse(invalidJson.stdout);
    assert.equal(invalidDiagnostics.ok, false);
    assert.equal(invalidDiagnostics.configuration.valid, false);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("remote recipe install requires explicit confirmation", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-install-"));
  try {
    await writeFile(
      path.join(tempDirectory, "provenance.json"),
      JSON.stringify({
        version: 1,
        sourceUrl: "https://example.com/recipes.json",
        sha256: "a".repeat(64),
        publisher: "Example",
        compatibility: { cliMajor: 0 },
      }),
    );
    const refused = runCli(
      ["source", "install", "provenance.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /without --yes/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("usage reports a telemetry-free local summary", () => {
  const usage = runCli(["usage"]);
  assert.equal(usage.status, 0, usage.stderr);
  assert.match(usage.stdout, /Telemetry: disabled/);
  assert.match(usage.stdout, /Templates: blog, static, api, web, docs, cli/);

  const json = runCli(["usage", "--json"]);
  assert.equal(json.status, 0, json.stderr);
  const summary = JSON.parse(json.stdout);
  assert.equal(summary.telemetry, false);
  assert.deepEqual(summary.templates, ["blog", "static", "api", "web", "docs", "cli"]);
});

test("local configuration supplies defaults and effective configuration is reported", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-config-"));
  const targetDirectory = path.join(tempDirectory, "configured-api");

  try {
    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({
        defaultTemplate: "api",
        targetDirectory: "configured-api",
      }),
    );

    const config = runCli(["config", "--json"], process.env, tempDirectory);
    assert.equal(config.status, 0, config.stderr);
    const effective = JSON.parse(config.stdout);
    assert.equal(effective.resolvedTemplate, "api");
    assert.equal(effective.resolvedTargetDirectory, targetDirectory);
    assert.equal(effective.defaultTemplate, "api");
    assert.equal(effective.targetDirectory, targetDirectory);
    assert.equal(effective.sources.defaultTemplate.kind, "local");
    assert.equal(effective.sources.targetDirectory.kind, "local");

    const fakeNpm = await createFakeNpm(tempDirectory);
    const launch = runCli(["start"], fakeNpm.env, tempDirectory);
    assert.equal(launch.status, 0, launch.stderr);
    assert.match(launch.stdout, /template=api \(config\)/);
    assert.match(launch.stdout, new RegExp(`targetDirectory=${targetDirectory}`));
    assert.equal(
      JSON.parse(await readFile(path.join(targetDirectory, "package.json"), "utf8")).name,
      "configured-api",
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team policy audit reports effective policy and violations", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-policy-audit-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        defaultTemplate: "web",
        policy: {
          approvedTemplates: ["blog"],
          targetDirectoryRoot: "projects",
        },
      }),
    );

    const text = runCli(["config", "policy"], process.env, tempDirectory);
    assert.equal(text.status, 2);
    assert.match(text.stdout, /Approved templates: blog/);
    assert.match(text.stdout, /Policy violations: template:web/);

    const json = runCli(["config", "policy", "--json"], process.env, tempDirectory);
    assert.equal(json.status, 2);
    const audit = JSON.parse(json.stdout);
    assert.equal(audit.effectiveTemplate, "web");
    assert.deepEqual(audit.violations, ["template:web"]);
    assert.equal(audit.sourceLockValid, true);
    assert.equal(audit.sourceBundleValid, true);
    assert.match(audit.fingerprint, /^[a-f0-9]{64}$/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team policy JSON exports source lock and bundle validity", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-policy-snapshot-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: { sourceBundleFile: "plans.bundle.json" },
      }),
    );
    const { createHash } = await import("node:crypto");
    const payload = JSON.stringify({ version: 1, plans: [] });
    const bundleSha = createHash("sha256").update(payload).digest("hex");
    await writeFile(
      path.join(tempDirectory, "plans.bundle.json"),
      JSON.stringify({
        version: 1,
        sha256: bundleSha,
        plans: [],
      }),
    );
    const audit = runCli(
      ["config", "policy", "--json"],
      process.env,
      tempDirectory,
    );
    assert.equal(audit.status, 0);
    const parsed = JSON.parse(audit.stdout);
    assert.equal(parsed.sourceLockValid, true);
    assert.equal(parsed.sourceBundleValid, true);
    assert.equal(parsed.sourceBundleSha256, bundleSha);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team policy validates signed remote source requirement", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-signed-policy-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: {
          approvedTemplates: ["blog"],
          requireSignedRemoteSources: true,
        },
      }),
    );
    const audit = runCli(
      ["config", "policy", "--json"],
      process.env,
      tempDirectory,
    );
    assert.equal(audit.status, 0);
    const parsed = JSON.parse(audit.stdout);
    assert.equal(parsed.requireSignedRemoteSources, true);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config audit summarizes template, target, lock, and violations", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-config-audit-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        defaultTemplate: "web",
        policy: {
          approvedTemplates: ["blog"],
          targetDirectoryRoot: "projects",
          sourceLockFile: "sources.lock.json",
        },
      }),
    );
    await writeFile(
      path.join(tempDirectory, "sources.lock.json"),
      JSON.stringify({
        version: 1,
        sha256: "0".repeat(64),
        snapshot: { version: 1, sources: [] },
      }),
    );
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
        }],
      }),
    );
    const audit = runCli(
      ["config", "audit", "--json"],
      process.env,
      tempDirectory,
    );
    assert.equal(audit.status, 2);
    const parsed = JSON.parse(audit.stdout);
    assert.equal(parsed.defaultTemplate, "web");
    assert.equal(parsed.sourceLockValid, false);
    assert.ok(parsed.violations.includes("template:web"));
    assert.ok(parsed.violations.includes("source-lock"));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team config init includes existing source lock and bundle", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-team-lock-bundle-init-"));
  try {
    await writeFile(
      path.join(tempDirectory, "sources.lock.json"),
      JSON.stringify({ version: 1, sha256: "0".repeat(64), snapshot: { version: 1, sources: [] } }),
    );
    await writeFile(
      path.join(tempDirectory, "plans.bundle.json"),
      JSON.stringify({ version: 1, sha256: "0".repeat(64), plans: [] }),
    );
    const initialized = runCli(
      ["config", "init", "--team"],
      process.env,
      tempDirectory,
    );
    assert.equal(initialized.status, 0, initialized.stderr);
    const team = JSON.parse(
      await readFile(path.join(tempDirectory, ".whyi", "team.json"), "utf8"),
    );
    assert.deepEqual(team.policy, {
      sourceLockFile: "sources.lock.json",
      sourceBundleFile: "plans.bundle.json",
    });
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team config init includes an existing source lock", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-team-lock-init-"));
  try {
    await writeFile(
      path.join(tempDirectory, "sources.lock.json"),
      JSON.stringify({ version: 1, sha256: "0".repeat(64), snapshot: { version: 1, sources: [] } }),
    );
    const initialized = runCli(
      ["config", "init", "--team"],
      process.env,
      tempDirectory,
    );
    assert.equal(initialized.status, 0, initialized.stderr);
    const team = JSON.parse(
      await readFile(path.join(tempDirectory, ".whyi", "team.json"), "utf8"),
    );
    assert.deepEqual(team.policy, { sourceLockFile: "sources.lock.json" });
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config audit save writes snapshot without overwriting", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-config-audit-save-"));
  try {
    const saved = runCli(
      ["config", "audit", "--save", "audit.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(saved.status, 0, saved.stderr);
    assert.match(saved.stdout, /Saved configuration audit/);
    const audit = JSON.parse(
      await readFile(path.join(tempDirectory, "audit.json"), "utf8"),
    );
    assert.equal(audit.sourceLockValid, true);
    assert.equal(audit.sourceBundleValid, true);

    const conflict = runCli(
      ["config", "audit", "--save", "audit.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(conflict.status, 4);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config audit reports source bundle validity", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-config-bundle-audit-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: { sourceBundleFile: "plans.bundle.json" },
      }),
    );
    await writeFile(
      path.join(tempDirectory, "plans.bundle.json"),
      JSON.stringify({
        version: 1,
        sha256: "0".repeat(64),
        plans: [],
      }),
    );
    const audit = runCli(
      ["config", "audit", "--json"],
      process.env,
      tempDirectory,
    );
    assert.equal(audit.status, 2);
    const parsed = JSON.parse(audit.stdout);
    assert.equal(parsed.sourceBundleValid, false);
    assert.equal(parsed.sourceBundleSha256, "0".repeat(64));
    assert.ok(parsed.violations.includes("source-bundle"));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team policy source bundle is validated before launch", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-bundle-policy-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: {
          approvedTemplates: ["blog"],
          sourceBundleFile: "plans.bundle.json",
        },
      }),
    );
    await writeFile(
      path.join(tempDirectory, "plans.bundle.json"),
      JSON.stringify({
        version: 1,
        sha256: "0".repeat(64),
        plans: [],
      }),
    );
    const validated = runCli(
      ["config", "validate"],
      process.env,
      tempDirectory,
    );
    assert.equal(validated.status, 4);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team policy source lock is validated before launch", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-source-lock-policy-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: {
          approvedTemplates: ["blog"],
          sourceLockFile: "sources.lock.json",
        },
      }),
    );
    await writeFile(
      path.join(tempDirectory, "sources.lock.json"),
      JSON.stringify({
        version: 1,
        sha256: "0".repeat(64),
        snapshot: { version: 1, sources: [] },
      }),
    );
    await writeFile(
      path.join(tempDirectory, ".whyi", "sources.json"),
      JSON.stringify({
        version: 1,
        sources: [{
          name: "trusted",
          sourceUrl: "https://example.com/recipe.json",
          sha256: "a".repeat(64),
          publisher: "Example",
          signed: true,
        }],
      }),
    );
    const validated = runCli(
      ["config", "validate"],
      process.env,
      tempDirectory,
    );
    assert.equal(validated.status, 4);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team policy rejects unapproved templates and targets outside the policy root", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-policy-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await mkdir(path.join(tempDirectory, "projects"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        policy: {
          approvedTemplates: ["blog"],
          targetDirectoryRoot: "projects",
        },
      }),
    );

    const unapproved = runCli(
      ["start", "web", path.join(tempDirectory, "projects", "my-web")],
      process.env,
      tempDirectory,
    );
    assert.equal(unapproved.status, 2);
    assert.match(unapproved.stderr, /does not approve template "web"/);

    const outside = runCli(
      ["start", "blog", path.join(tempDirectory, "outside-blog")],
      process.env,
      tempDirectory,
    );
    assert.equal(outside.status, 2);
    assert.match(outside.stderr, /requires targets inside/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team configuration provides repository defaults below personal configuration", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-team-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({
        version: 1,
        defaultTemplate: "static",
        targetDirectory: "team-site",
      }),
    );
    const team = runCli(["config", "--json"], process.env, tempDirectory);
    assert.equal(team.status, 0, team.stderr);
    const effective = JSON.parse(team.stdout);
    assert.equal(effective.defaultTemplate, "static");
    assert.equal(effective.targetDirectory, path.join(tempDirectory, "team-site"));
    assert.equal(effective.sources.defaultTemplate.kind, "team");
    assert.equal(effective.sources.targetDirectory.kind, "team");

    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({
        version: 1,
        defaultTemplate: "api",
        targetDirectory: "personal-api",
      }),
    );
    const personal = runCli(["config", "--json"], process.env, tempDirectory);
    assert.equal(personal.status, 0, personal.stderr);
    const overridden = JSON.parse(personal.stdout);
    assert.equal(overridden.defaultTemplate, "api");
    assert.equal(overridden.targetDirectory, path.join(tempDirectory, "personal-api"));
    assert.equal(overridden.sources.defaultTemplate.kind, "local");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("explicit directory overrides local configuration and invalid JSON fails safely", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-config-"));
  const explicitDirectory = path.join(tempDirectory, "explicit-site");

  try {
    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({ targetDirectory: "configured-api" }),
    );
    const fakeNpm = await createFakeNpm(tempDirectory);
    const launch = runCli(["start", "static", explicitDirectory], fakeNpm.env, tempDirectory);
    assert.equal(launch.status, 0, launch.stderr);
    assert.match(launch.stdout, /template=static \(command\)/);
    assert.match(launch.stdout, new RegExp(`targetDirectory=${explicitDirectory}`));

    await writeFile(path.join(tempDirectory, ".whyi.json"), "{invalid");
    const invalid = runCli(["config"], process.env, tempDirectory);
    assert.equal(invalid.status, 2);
    assert.match(invalid.stderr, /Invalid JSON in configuration/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("unknown keys, unsupported versions, and unknown templates fail configuration safely", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-config-"));

  try {
    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({ defaultTemplate: "api", unknown: true }),
    );
    const unknown = runCli(["config"], process.env, tempDirectory);
    assert.equal(unknown.status, 2);
    assert.match(unknown.stderr, /Unknown configuration key "unknown"/);

    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({ version: 2, defaultTemplate: "api" }),
    );
    const version = runCli(["config"], process.env, tempDirectory);
    assert.equal(version.status, 2);
    assert.match(version.stderr, /Unsupported configuration version 2/);

    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({ version: 1, launch: { typo: "value" } }),
    );
    const nested = runCli(["config"], process.env, tempDirectory);
    assert.equal(nested.status, 2);
    assert.match(nested.stderr, /Unknown configuration key "launch\.typo"/);

    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({ defaultTemplate: "missing-template" }),
    );
    const missingTemplate = runCli(["config"], process.env, tempDirectory);
    assert.equal(missingTemplate.status, 2);
    assert.match(missingTemplate.stderr, /not registered/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("project-local configuration reset requires explicit local scope", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-reset-"));
  const configPath = path.join(tempDirectory, ".whyi.json");

  try {
    await writeFile(configPath, JSON.stringify({ defaultTemplate: "static" }));
    const refused = runCli(["config", "reset"], process.env, tempDirectory);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /without --local/);
    assert.equal(
      JSON.parse(await readFile(configPath, "utf8")).defaultTemplate,
      "static",
    );

    await writeFile(configPath, JSON.stringify({ defaultTemplate: "static" }));
    const reset = runCli(["config", "reset", "--local"], process.env, tempDirectory);
    assert.equal(reset.status, 0, reset.stderr);
    assert.match(reset.stdout, /config.*removed/i);
    await assert.rejects(readFile(configPath, "utf8"));
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("team configuration can be initialized and validated safely", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-team-init-"));
  try {
    const initialized = runCli(["config", "init", "--team"], process.env, tempDirectory);
    assert.equal(initialized.status, 0, initialized.stderr);
    assert.match(initialized.stdout, /\.whyi\/team\.json/);

    const teamConfig = JSON.parse(
      await readFile(path.join(tempDirectory, ".whyi", "team.json"), "utf8"),
    );
    assert.deepEqual(teamConfig, { version: 1, defaultTemplate: "blog" });

    const validated = runCli(["config", "validate"], process.env, tempDirectory);
    assert.equal(validated.status, 0, validated.stderr);
    assert.match(validated.stdout, /PASS effective configuration/);
    assert.match(validated.stdout, /defaultTemplate: blog \(team\)/);

    const conflict = runCli(["config", "init", "--team"], process.env, tempDirectory);
    assert.equal(conflict.status, 4);
    assert.match(conflict.stderr, /Team configuration already exists/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config validate rejects an unknown effective template", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-team-invalid-"));
  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "team.json"),
      JSON.stringify({ version: 1, defaultTemplate: "missing" }),
    );
    const validated = runCli(["config", "validate"], process.env, tempDirectory);
    assert.equal(validated.status, 2);
    assert.match(validated.stderr, /not registered/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config compare-audits matches identical verified snapshots", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-audit-compare-"));
  try {
    const saved = runCli(
      ["config", "audit", "--save", "audit.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(saved.status, 0, saved.stderr);
    await writeFile(
      path.join(tempDirectory, "audit-copy.json"),
      await readFile(path.join(tempDirectory, "audit.json"), "utf8"),
    );
    const compared = runCli(
      ["config", "compare-audits", "audit.json", "audit-copy.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(compared.status, 0, compared.stderr);
    assert.match(compared.stdout, /Configuration audits match/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config bundle-audits creates a checksum bundle", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-audit-bundle-"));
  try {
    const left = path.join(tempDirectory, "left.json");
    const right = path.join(tempDirectory, "right.json");
    const leftPayload = { defaultTemplate: "blog" };
    const rightPayload = { defaultTemplate: "static" };
    const { createHash } = await import("node:crypto");
    await writeFile(left, JSON.stringify({
      ...leftPayload,
      fingerprint: createHash("sha256").update(JSON.stringify(leftPayload)).digest("hex"),
    }));
    await writeFile(right, JSON.stringify({
      ...rightPayload,
      fingerprint: createHash("sha256").update(JSON.stringify(rightPayload)).digest("hex"),
    }));
    const output = path.join(tempDirectory, "audits.bundle.json");
    const bundled = runCli(
      ["config", "bundle-audits", left, right, "--output", output],
      process.env,
      tempDirectory,
    );
    assert.equal(bundled.status, 0, bundled.stderr);
    assert.match(bundled.stdout, /Saved config audit bundle/);
    const parsed = JSON.parse(await readFile(output, "utf8"));
    assert.equal(parsed.version, 1);
    assert.equal(parsed.audits.length, 2);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config verify-audit-bundle validates referenced audits", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-audit-bundle-verify-"));
  try {
    const leftPayload = { defaultTemplate: "blog" };
    const rightPayload = { defaultTemplate: "static" };
    const { createHash } = await import("node:crypto");
    const leftFingerprint = createHash("sha256").update(JSON.stringify(leftPayload)).digest("hex");
    const rightFingerprint = createHash("sha256").update(JSON.stringify(rightPayload)).digest("hex");
    await writeFile(
      path.join(tempDirectory, "left.json"),
      JSON.stringify({ ...leftPayload, fingerprint: leftFingerprint }),
    );
    await writeFile(
      path.join(tempDirectory, "right.json"),
      JSON.stringify({ ...rightPayload, fingerprint: rightFingerprint }),
    );
    const audits = [
      { file: "left.json", fingerprint: leftFingerprint },
      { file: "right.json", fingerprint: rightFingerprint },
    ];
    const payload = JSON.stringify({ version: 1, audits });
    const sha256 = createHash("sha256").update(payload).digest("hex");
    await writeFile(
      path.join(tempDirectory, "audits.bundle.json"),
      JSON.stringify({ version: 1, sha256, audits }),
    );
    const verified = runCli(
      ["config", "verify-audit-bundle", "audits.bundle.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /audit bundle verified/i);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config verify-audit validates saved audit fingerprints", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-audit-verify-"));
  try {
    const saved = runCli(
      ["config", "audit", "--save", "audit.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(saved.status, 0, saved.stderr);
    const verified = runCli(
      ["config", "verify-audit", "audit.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /fingerprint verified/);

    const auditPath = path.join(tempDirectory, "audit.json");
    const parsed = JSON.parse(await readFile(auditPath, "utf8"));
    parsed.targetDirectory = "/tampered";
    await writeFile(auditPath, JSON.stringify(parsed));
    const tampered = runCli(
      ["config", "verify-audit", "audit.json"],
      process.env,
      tempDirectory,
    );
    assert.equal(tampered.status, 6);
    assert.match(tampered.stderr, /fingerprint mismatch/i);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("config migrate preview identifies legacy keys without changing files", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-migrate-"));
  const configPath = path.join(tempDirectory, ".whyi.json");

  try {
    await writeFile(
      configPath,
      JSON.stringify({
        template: "web",
        directory: "./site",
        launch: { defaultTemplate: "static" },
      }),
    );

    const refused = runCli(["config", "migrate"], process.env, tempDirectory);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /Re-run with --dry-run/);

    const preview = runCli(
      ["config", "migrate", "--dry-run"],
      process.env,
      tempDirectory,
    );
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /replace alias "template"/);
    assert.match(preview.stdout, /replace alias "directory"/);
    assert.match(preview.stdout, /flatten supported "launch" fields/);
    assert.match(preview.stdout, /no files changed/);

    const unchanged = JSON.parse(await readFile(configPath, "utf8"));
    assert.equal(unchanged.template, "web");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("governed local recipe loads without discovery-time code execution", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-local-recipe-"));
  const recipeDirectory = path.join(tempDirectory, ".whyi", "recipes");
  const templateDirectory = path.join(recipeDirectory, "handbook");
  const targetDirectory = path.join(tempDirectory, "my-docs");

  try {
    await mkdir(templateDirectory, { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "recipes.json"),
      JSON.stringify({
        version: 1,
        recipes: [{
          name: "handbook",
          description: "Create and validate a local handbook site",
          templateDirectory: ".whyi/recipes/handbook",
          buildOutputs: ["dist/index.html"],
          nextSteps: ["npm run dev"],
        }],
      }),
    );
    await writeFile(
      path.join(templateDirectory, "package.json"),
      JSON.stringify({
        name: "{{PACKAGE_NAME}}",
        scripts: { dev: "node dev.mjs", build: "node build.mjs" },
      }),
    );
    await writeFile(
      path.join(templateDirectory, "README.md"),
      "# {{PROJECT_NAME}}\n",
    );

    const fakeNpm = await createFakeNpm(tempDirectory);
    const launch = runCli(["start", "handbook", targetDirectory], fakeNpm.env, tempDirectory);
    assert.equal(launch.status, 0, launch.stderr);
    assert.match(launch.stdout, /Create and validate a local handbook site/);

    const packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(packageJson.name, "my-docs");
    assert.equal(
      await readFile(path.join(targetDirectory, "README.md"), "utf8"),
      "# my-docs\n",
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("local recipe manifest rejects path escape and symbolic links", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-local-invalid-"));

  try {
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "recipes.json"),
      JSON.stringify({
        version: 1,
        recipes: [{
          name: "outside",
          description: "Outside",
          templateDirectory: "../outside",
          buildOutputs: ["dist/index.html"],
          nextSteps: ["npm run dev"],
        }],
      }),
    );
    const escape = runCli(["templates"], process.env, tempDirectory);
    assert.equal(escape.status, 2);
    assert.match(escape.stderr, /templateDirectory must stay inside/);

    await rm(path.join(tempDirectory, ".whyi", "recipes.json"));
    await mkdir(path.join(tempDirectory, "recipe"), { recursive: true });
    await writeFile(path.join(tempDirectory, "recipe", "README.md"), "# Test\n");
    await mkdir(path.join(tempDirectory, ".whyi"), { recursive: true });
    await writeFile(
      path.join(tempDirectory, ".whyi", "recipes.json"),
      JSON.stringify({
        version: 1,
        recipes: [{
          name: "linked",
          description: "Linked",
          templateDirectory: "recipe",
          buildOutputs: ["dist/index.html"],
          nextSteps: ["npm run dev"],
        }],
      }),
    );
    await mkdir(path.join(tempDirectory, "linked-target"), { recursive: true });
    await writeFile(path.join(tempDirectory, "linked-target", "README.md"), "# Linked\n");
    await rm(path.join(tempDirectory, "recipe", "README.md"), { force: true });
    await symlink(
      "../linked-target/README.md",
      path.join(tempDirectory, "recipe", "README.md"),
    );
    const linked = runCli(["templates"], process.env, tempDirectory);
    assert.equal(linked.status, 2);
    assert.match(linked.stderr, /cannot contain symbolic links/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("doctor reports partial launch recovery guidance", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-doctor-partial-"));
  try {
    await writeFile(
      path.join(tempDirectory, ".whyi-partial.json"),
      JSON.stringify({ template: "docs", phase: "build" }),
    );
    const doctor = runCli(["doctor"], process.env, tempDirectory);
    assert.match(doctor.stdout, /WARN partial launch docs \(build\)/);
    assert.match(doctor.stdout, /Recovery:/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("lifecycle status recognizes docs projects and reports next steps", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-status-docs-"));
  const docsDirectory = path.join(tempDirectory, "my-docs");
  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const launched = runCli(["start", "docs", docsDirectory], fakeNpm.env);
    assert.equal(launched.status, 0, launched.stderr);
    assert.match(launched.stdout, /Next steps:/);
    assert.match(launched.stdout, /npm run dev/);

    const status = runCli(["status", docsDirectory]);
    assert.equal(status.status, 0, status.stderr);
    assert.match(status.stdout, /Type: docs/);
    assert.match(status.stdout, /Next step: npm run dev/);

    const jsonStatus = runCli(["status", docsDirectory, "--json"]);
    assert.equal(jsonStatus.status, 0, jsonStatus.stderr);
    const statusJson = JSON.parse(jsonStatus.stdout);
    assert.equal(statusJson.project, docsDirectory);
    assert.equal(statusJson.type, "docs");
    assert.equal(statusJson.package, "my-docs");
    assert.equal(statusJson.developmentCommand, "npm run dev");
    assert.equal(statusJson.partial, null);
    assert.deepEqual(statusJson.nextSteps, ["npm run dev"]);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("lifecycle status recognizes generated native projects", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-status-"));
  const blogDirectory = path.join(tempDirectory, "my-blog");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const launched = runCli(["start", "blog", blogDirectory], fakeNpm.env);
    assert.equal(launched.status, 0, launched.stderr);

    const status = runCli(["status", blogDirectory]);
    assert.equal(status.status, 0, status.stderr);
    assert.match(status.stdout, /Type: blog/);
    assert.match(status.stdout, /Package: my-blog/);
    assert.match(status.stdout, /Development command: npm run dev/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("update dry-run reports recipe drift without changing files", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-update-"));
  const webDirectory = path.join(tempDirectory, "my-web");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const launched = runCli(["start", "web", webDirectory], fakeNpm.env);
    assert.equal(launched.status, 0, launched.stderr);

    const refused = runCli(["update", webDirectory]);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /Re-run with --dry-run/);

    const plan = runCli(["update", webDirectory, "--dry-run"]);
    assert.equal(plan.status, 0, plan.stderr);
    assert.match(plan.stdout, /Update plan: web project/);
    assert.match(plan.stdout, /package script "dev": matches/);
    assert.match(plan.stdout, /no files changed|no drift detected/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("lifecycle build and preview run native scripts", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-lifecycle-"));
  const webDirectory = path.join(tempDirectory, "my-web");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const launched = runCli(["start", "web", webDirectory], fakeNpm.env);
    assert.equal(launched.status, 0, launched.stderr);

    const build = runCli(["build", webDirectory], fakeNpm.env);
    assert.equal(build.status, 0, build.stderr);
    assert.match(build.stdout, /Running native build command/);

    const preview = runCli(["preview", webDirectory], fakeNpm.env);
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /Running native preview command/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("lifecycle dev runs native tooling and unsupported projects fail clearly", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-dev-"));
  const apiDirectory = path.join(tempDirectory, "my-api");
  const unsupportedDirectory = path.join(tempDirectory, "unsupported");

  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    const launched = runCli(["start", "api", apiDirectory], fakeNpm.env);
    assert.equal(launched.status, 0, launched.stderr);

    await mkdir(unsupportedDirectory);
    await writeFile(
      path.join(unsupportedDirectory, "package.json"),
      JSON.stringify({ name: "unsupported", scripts: {} }),
    );

    const dev = runCli(["dev", apiDirectory], fakeNpm.env);
    assert.equal(dev.status, 0, dev.stderr);
    assert.match(dev.stdout, /Running native development command/);

    const unsupported = runCli(["status", unsupportedDirectory]);
    assert.equal(unsupported.status, 4);
    assert.match(unsupported.stderr, /No supported native project/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

function runCli(args, environment = process.env, cwd = process.cwd(), input) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    env: environment,
    cwd,
    input,
  });
}

async function createFakeNpm(tempDirectory, extraEnvironment = {}) {
  const binDirectory = path.join(tempDirectory, "fake-bin");
  const npmPath = path.join(binDirectory, "npm");
  const callsPath = path.join(tempDirectory, "npm-calls.jsonl");
  await mkdir(binDirectory);
  await writeFile(
    npmPath,
    `#!/usr/bin/env node
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
appendFileSync(process.env.WHYI_TEST_NPM_CALLS, JSON.stringify(args) + "\\n");

if (args.length === 1 && args[0] === "--version") {
  console.log(process.env.WHYI_TEST_NPM_VERSION ?? "10.8.2");
  process.exit(0);
}
if (args[0] === "install") {
  process.exit(0);
}
if (args[0] === "run" && args[1] === "dev") {
  process.exit(0);
}
if (args[0] === "run" && args[1] === "preview") {
  process.exit(0);
}
if (args[0] === "run" && args[1] === "build") {
  if (process.env.WHYI_TEST_FAIL_BUILD) {
    process.exit(1);
  }
  if (process.env.WHYI_TEST_SKIP_BUILD_OUTPUT) {
    process.exit(0);
  }
  for (const file of [
    "dist/index.html",
    "dist/blog/index.html",
    "dist/blog/first-post/index.html",
    "dist/about/index.html",
    "dist/guides/getting-started/index.html",
    "dist/cli.mjs",
    "dist/server.mjs",
  ]) {
    const output = path.join(process.cwd(), file);
    mkdirSync(path.dirname(output), { recursive: true });
    writeFileSync(output, "<!doctype html>");
  }
  process.exit(0);
}
process.exit(1);
`,
    "utf8",
  );
  await chmod(npmPath, 0o755);

  return {
    callsPath,
    env: {
      ...process.env,
      PATH: `${binDirectory}${path.delimiter}${process.env.PATH ?? ""}`,
      WHYI_TEST_NPM_CALLS: callsPath,
      ...extraEnvironment,
    },
  };
}
