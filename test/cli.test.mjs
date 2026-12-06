import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const cliPath = path.resolve("dist/index.js");

test("public docs reflect the curated template set", async () => {
  const readme = await readFile("README.md", "utf8");
  const landing = await readFile("docs/index.html", "utf8");
  const recipes = await readFile("docs/recipes.md", "utf8");

  for (const name of [
    "blog", "static", "api", "web", "docs",
    "cli", "resume", "portfolio", "landing", "contact",
  ]) {
    assert.ok(
      readme.includes(name) || readme.includes(`whyi start ${name}`),
      `README missing ${name}`,
    );
  }

  assert.match(landing, /<strong>10<\/strong>/);
  assert.match(landing, /whyi start contact/);
  assert.match(landing, /whyi start landing/);
  for (const name of ["Resume", "Portfolio", "Landing", "Contact"]) {
    assert.ok(recipes.includes(`## ${name}`), `Recipes missing ${name}`);
  }

  const gif = await stat("docs/assets/whyi-mvp-demo.gif");
  assert.ok(gif.size > 100_000);
});

test("styled static templates contain responsive CSS and visual sections", async () => {
  const checks = [
    ["landing", "templates/landing/src/pages/index.astro", ["<style>", "@media", "Get started", ".hero"]],
    ["portfolio", "templates/portfolio/src/pages/index.astro", ["<style>", "@media", "Projects", ".grid"]],
    ["resume", "templates/resume/src/pages/index.astro", ["<style>", "@media", "Experience", "Skills"]],
    ["contact", "templates/contact/src/pages/index.astro", ["<style>", "@media", "Name", "Message"]],
    ["static", "templates/static/src/pages/index.astro", ["<style>", "A clear place", "Learn more"]],
    ["docs", "templates/docs/src/layouts/DocsLayout.astro", ["<style", "@media", "Documentation"]],
  ];
  for (const [name, file, markers] of checks) {
    const source = await readFile(file, "utf8");
    for (const marker of markers) {
      assert.ok(
        source.includes(marker),
        `${name} template is missing visual marker "${marker}"`,
      );
    }
  }

  const webCss = await readFile("templates/web/src/style.css", "utf8");
  assert.match(webCss, /@media|grid|flex|box-shadow/i);
});

test("template registry exposes only curated templates", async () => {
  const { getTemplate, listTemplates } = await import(
    `../dist/template-registry.js?test=${Date.now()}`,
  );
  assert.deepEqual(
    listTemplates().map((template) => template.name),
    ["blog", "static", "api", "web", "docs", "cli", "resume", "portfolio", "landing", "contact"],
  );
  const resume = getTemplate("resume");
  assert.ok(resume);
  assert.deepEqual(resume.buildOutputs, ["dist/index.html"]);
});

test("package metadata and packed files expose the curated templates", async () => {
  const packageJson = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(packageJson.bin.whyi, "./dist/index.js");
  assert.ok(packageJson.files.includes("dist"));
  assert.ok(packageJson.files.includes("templates"));
  assert.equal((await stat("dist/index.js")).mode & 0o111, 0o111);

  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-pack-"));
  try {
    const packed = spawnSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--pack-destination", tempDirectory],
      { cwd: path.resolve("."), encoding: "utf8" },
    );
    assert.equal(packed.status, 0, packed.stderr);
    const files = new Set(
      JSON.parse(packed.stdout)[0].files.map((file) => file.path),
    );
    for (const template of ["blog", "static", "api", "web", "docs", "cli", "resume", "portfolio", "landing", "contact"]) {
      assert.ok(files.has(`dist/templates/${template}/package.json`));
      assert.ok(files.has(`dist/templates/${template}/README.md`));
    }
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("built-in templates create native projects", async () => {
  const cases = [
    ["blog", "my-blog", "Astro production build"],
    ["static", "my-static", "Astro production build"],
    ["api", "my-api", "Native Node.js API build"],
    ["web", "my-web", "Vite production build"],
    ["docs", "my-docs", "Astro documentation build"],
    ["cli", "my-cli", "Native Node.js CLI build"],
    ["resume", "my-resume", "Astro resume build"],
    ["portfolio", "my-portfolio", "Astro portfolio build"],
    ["landing", "my-landing", "Astro landing page build"],
    ["contact", "my-contact", "Astro contact page build"],
  ];
  for (const [template, directoryName, buildDescription] of cases) {
    const tempDirectory = await mkdtemp(path.join(tmpdir(), `whyi-${template}-`));
    try {
      const targetDirectory = path.join(tempDirectory, directoryName);
      const fakeNpm = await createFakeNpm(tempDirectory);
      const result = runCli(["start", template, targetDirectory], fakeNpm.env);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, new RegExp(buildDescription));
      assert.match(result.stdout, /Created and validated/);
      const packageJson = JSON.parse(
        await readFile(path.join(targetDirectory, "package.json"), "utf8"),
      );
      assert.equal(packageJson.name, directoryName);
    } finally {
      await rm(tempDirectory, { recursive: true, force: true });
    }
  }
});

test("non-empty and partial targets are protected", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-conflict-"));
  const targetDirectory = path.join(tempDirectory, "my-resume");
  try {
    await mkdir(targetDirectory);
    await writeFile(path.join(targetDirectory, "KEEP.txt"), "keep");
    const conflict = runCli(["start", "resume", targetDirectory]);
    assert.equal(conflict.status, 4);
    await rm(path.join(targetDirectory, "KEEP.txt"));
    await writeFile(
      path.join(targetDirectory, ".whyi-partial.json"),
      JSON.stringify({ template: "resume", phase: "build" }),
    );
    const partial = runCli(["start", "resume", targetDirectory]);
    assert.equal(partial.status, 4);
    assert.match(partial.stderr, /Partial project state/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("project-local configuration supplies template and target", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-config-"));
  const targetDirectory = path.join(tempDirectory, "configured-resume");
  try {
    await writeFile(
      path.join(tempDirectory, ".whyi.json"),
      JSON.stringify({
        defaultTemplate: "resume",
        targetDirectory,
      }),
    );
    const fakeNpm = await createFakeNpm(tempDirectory);
    const launch = runCli(["start"], fakeNpm.env, tempDirectory);
    assert.equal(launch.status, 0, launch.stderr);
    assert.match(launch.stdout, /template=resume \(config\)/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("CLI help and template discovery remain available", () => {
  const help = runCli(["start", "--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /resume\s+Create and validate a static resume site/);
  const templates = runCli(["templates"]);
  assert.equal(templates.status, 0);
  assert.match(templates.stdout, /resume\s+Create and validate a static resume site/);
});

function runCli(args, environment = process.env, cwd = process.cwd()) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    env: environment,
    cwd,
  });
}

async function createFakeNpm(tempDirectory) {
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
  console.log("10.8.2");
  process.exit(0);
}
if (args[0] === "install") {
  process.exit(0);
}
if (args[0] === "run" && args[1] === "build") {
  for (const file of [
    "dist/index.html",
    "dist/blog/index.html",
    "dist/blog/first-post/index.html",
    "dist/about/index.html",
    "dist/guides/getting-started/index.html",
    "dist/server.mjs",
    "dist/cli.mjs",
    "dist/index.html",
    "dist/index.html",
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
    },
  };
}
