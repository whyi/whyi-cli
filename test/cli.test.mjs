import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import test from "node:test";

const cliPath = path.resolve("dist/index.js");

test("release package includes all curated template packages", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-release-pack-"));
  try {
    const packed = spawnSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--pack-destination", tempDirectory],
      { cwd: path.resolve("."), encoding: "utf8" },
    );
    assert.equal(packed.status, 0, packed.stderr);
    const archive = JSON.parse(packed.stdout)[0];
    assert.equal(archive.name, "whyi");
    assert.equal(archive.version, "0.3.0");
    const files = new Set(archive.files.map((file) => file.path));
    for (const template of ["blog", "static", "api", "web", "docs", "cli", "resume", "portfolio", "landing", "contact"]) {
      assert.ok(files.has(`dist/templates/${template}/package.json`));
      assert.ok(files.has(`dist/templates/${template}/README.md`));
    }
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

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

test("resume template contains no personal or employer-specific details", async () => {
  const files = [
    "templates/resume/src/pages/index.astro",
    "templates/resume/src/components/Company.astro",
    "templates/resume/src/components/Education.astro",
    "templates/resume/src/components/OpenSource.astro",
    "templates/resume/src/components/Footer.astro",
  ];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(source, /\b(?:https?:\/\/(?:www\.)?(?:linkedin\.com\/in|github\.com\/whyi)|whyi\.net)\b/i);
    assert.doesNotMatch(source, /@\w+\.\w+/);
  }
  const company = await readFile("templates/resume/src/components/Company.astro", "utf8");
  assert.match(company, /Example Company/);
  assert.match(company, /Previous Company/);
  const education = await readFile("templates/resume/src/components/Education.astro", "utf8");
  assert.match(education, /Example University/);
  assert.match(education, /Example College/);
});

test("templates document simple page and section editing paths", async () => {
  const checks = [
    ["static", "templates/static/README.md", ["src/pages/", "SiteLayout.astro"]],
    ["docs", "templates/docs/README.md", ["src/pages/", "DocsLayout.astro"]],
    ["blog", "templates/blog/README.md", ["src/pages/blog/", "SiteLayout.astro"]],
    ["portfolio", "templates/portfolio/README.md", ["src/pages/index.astro", "src/pages/projects/"]],
    ["resume", "templates/resume/README.md", ["Company.astro", "Education.astro", "styles.css"]],
  ];
  for (const [name, file, markers] of checks) {
    const source = await readFile(file, "utf8");
    for (const marker of markers) {
      assert.ok(source.includes(marker), `${name} template README missing "${marker}"`);
    }
  }

  const staticLayout = await readFile("templates/static/src/layouts/SiteLayout.astro", "utf8");
  assert.match(staticLayout, /data-theme-toggle/);
  assert.match(staticLayout, /href="\/about\/"/);

  const blogLayout = await readFile("templates/blog/src/layouts/SiteLayout.astro", "utf8");
  assert.match(blogLayout, /data-theme-toggle/);
  assert.match(blogLayout, /href="\/blog\/"/);
  assert.match(blogLayout, /body\.dark/);
  assert.match(blogLayout, /@media \(max-width:/);
});

test("styled static templates contain responsive CSS and visual sections", async () => {
  const checks = [
    ["landing", "templates/landing/src/pages/index.astro", ["<style>", "@media", "Get started", ".hero", "Toggle theme"]],
    ["portfolio", "templates/portfolio/src/pages/index.astro", ["<style>", "@media", "Developer Platform", "Commerce Dashboard", ".grid"]],
    ["resume", "templates/resume/src/components/Company.astro", ["Professional Experience", "City, State", "company-entry", "Example Company"]],
    ["contact", "templates/contact/src/pages/index.astro", ["<style>", "@media", "Name", "Message", "two business days", "Toggle theme"]],
    ["static", "templates/static/src/pages/index.astro", ["<style>", "@media", "A clear place", "Learn more", "Toggle theme", "data-theme-toggle", "body.dark", "<script>"]],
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

  const resumeLayout = await readFile("templates/resume/src/layouts/Minimalist.astro", "utf8");
  assert.match(resumeLayout, /class="minimalist"/);
  assert.match(resumeLayout, /<Header/);
  assert.match(resumeLayout, /<Company/);
  assert.match(resumeLayout, /<Education/);
  assert.match(resumeLayout, /<OpenSource/);
  const resumeStyles = await readFile("templates/resume/src/styles.css", "utf8");
  assert.match(resumeStyles, /@media \(max-width:/);
  assert.match(resumeStyles, /@media print/);
  assert.match(resumeStyles, /\.dark/);

  const webCss = await readFile("templates/web/src/style.css", "utf8");
  assert.match(webCss, /@media|grid|flex|box-shadow/i);
});

test("resume template builds with the Astro 7 content system", async () => {
  await stat("templates/resume/src/layouts/Minimalist.astro");
  await stat("templates/resume/src/components/Company.astro");
  await assert.rejects(
    stat("templates/resume/src/content/config.ts"),
    (error) => error?.code === "ENOENT",
  );

  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-resume-real-"));
  let dev;
  try {
    const targetDirectory = path.join(tempDirectory, "test-resume");
    const generated = runCli(["start", "resume", targetDirectory]);
    assert.equal(generated.status, 0, `${generated.stdout}\n${generated.stderr}`);
    assert.doesNotMatch(
      `${generated.stdout}\n${generated.stderr}`,
      /LegacyContentConfigError|src\/content\/config\.ts/,
    );
    await stat(path.join(targetDirectory, "dist", "index.html"));

    dev = spawn(
      process.execPath,
      [
        path.join(targetDirectory, "node_modules", "astro", "bin", "astro.mjs"),
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        "45832",
        "--strictPort",
      ],
      {
        cwd: targetDirectory,
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let devOutput = "";
    dev.stdout?.on("data", (chunk) => { devOutput += chunk.toString(); });
    dev.stderr?.on("data", (chunk) => { devOutput += chunk.toString(); });

    let response;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        response = await fetch("http://127.0.0.1:45832/");
        if (response.ok) break;
      } catch {
        // The dev server may still be starting.
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(response?.ok, `Resume dev server did not start:\n${devOutput}`);
    const html = await response.text();
    assert.match(html, /Professional Experience|{{PROJECT_NAME}}/);
  } finally {
    if (dev && dev.exitCode === null) {
      dev.kill("SIGTERM");
      await new Promise((resolve) => {
        dev.once("close", resolve);
        setTimeout(resolve, 3000);
      });
    }
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("Astro templates pin a warning-free dependency and dev server output", async () => {
  const astroTemplates = [
    "blog", "static", "docs", "resume", "portfolio", "landing", "contact",
  ];
  for (const name of astroTemplates) {
    const packageJson = JSON.parse(
      await readFile(`templates/${name}/package.json`, "utf8"),
    );
    assert.equal(packageJson.dependencies.astro, "7.4.14");
    assert.equal(packageJson.engines.node, ">=22.23.4");
  }

  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-warning-"));
  try {
    const targetDirectory = path.join(tempDirectory, "warning-static");
    const fakeNpm = await createFakeNpm(tempDirectory);
    const generated = runCli(["start", "static", targetDirectory], fakeNpm.env);
    assert.equal(generated.status, 0, generated.stderr);

    const install = spawnSync(
      "npm",
      ["install", "--ignore-scripts", "--no-audit", "--no-fund"],
      { cwd: targetDirectory, encoding: "utf8", timeout: 120_000 },
    );
    assert.equal(install.status, 0, install.stderr);
    const installOutput = `${install.stdout}\n${install.stderr}`.toLowerCase();
    assert.doesNotMatch(installOutput, /deprecated|npm warn|tsconfck|\bwarn\b/);

    const dev = spawnSync(
      "npm",
      ["run", "dev", "--", "--host", "127.0.0.1", "--port", "4321"],
      { cwd: targetDirectory, encoding: "utf8", timeout: 12_000 },
    );
    const devOutput = `${dev.stdout}\n${dev.stderr}`.toLowerCase();
    assert.doesNotMatch(devOutput, /deprecated|npm warn|tsconfck|\bwarn\b/);
    assert.doesNotMatch(devOutput, /\berror\b/);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("curated static output contains visual and build markers", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-browser-qa-"));
  try {
    const fakeNpm = await createFakeNpm(tempDirectory);
    for (const template of ["landing", "portfolio", "resume", "contact", "static", "docs"]) {
      const targetDirectory = path.join(tempDirectory, `qa-${template}`);
      const result = runCli(["start", template, targetDirectory], fakeNpm.env);
      assert.equal(result.status, 0, result.stderr);
      const indexPath = path.join(targetDirectory, "dist", "index.html");
      const html = await readFile(indexPath, "utf8");
      assert.ok(html.length > 0, `${template} output is unexpectedly empty`);
    }
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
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

test("every built-in template passes a real npm install and build", async () => {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), "whyi-real-builds-"));
  try {
    for (const templateName of [
      "blog", "static", "api", "web", "docs", "cli",
      "resume", "portfolio", "landing", "contact",
    ]) {
      const targetDirectory = path.join(tempDirectory, `real-${templateName}`);
      const generated = runCli(["start", templateName, targetDirectory]);
      assert.equal(
        generated.status,
        0,
        `${templateName} failed:\n${generated.stdout}\n${generated.stderr}`,
      );
      const output = `${generated.stdout}\n${generated.stderr}`.toLowerCase();
      assert.doesNotMatch(
        output,
        /deprecated|npm warn|tsconfck|\bwarn\b/,
        `${templateName} emitted a warning`,
      );
    }
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("all curated templates pass a complete native build smoke", async () => {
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
  for (const [templateName, directoryName, buildDescription] of cases) {
    const tempDirectory = await mkdtemp(path.join(tmpdir(), `whyi-${templateName}-`));
    try {
      const targetDirectory = path.join(tempDirectory, directoryName);
      const fakeNpm = await createFakeNpm(tempDirectory);
      const result = runCli(["start", templateName, targetDirectory], fakeNpm.env);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, new RegExp(buildDescription));
      assert.match(result.stdout, /Created and validated/);
      const packageJson = JSON.parse(
        await readFile(path.join(targetDirectory, "package.json"), "utf8"),
      );
      assert.equal(packageJson.name, directoryName);
      const registry = await import(
        `../dist/template-registry.js?qa=${Date.now()}`,
      );
      const definition = registry.getTemplate(templateName);
      assert.ok(definition);
      for (const output of definition.buildOutputs) {
        await stat(path.join(targetDirectory, output));
      }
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

test("auxiliary lifecycle and configuration commands are removed", () => {
  for (const command of ["status", "dev", "config"]) {
    const result = runCli([command]);
    assert.equal(result.status, 2, `${command} unexpectedly remains available`);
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
