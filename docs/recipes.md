# Built-in Recipes

## Discovery

Use `whyi templates` to list built-in recipes or `whyi start --help` to view project types alongside launch guidance.

## Blog

- **Command:** `whyi start blog <directory>`
- **Stack:** Astro static site
- **Purpose:** A small content-focused blog with a home page, blog index, and sample post.
- **Requirements:** Node.js 22.19 or newer and npm 9.6.5 or newer.
- **Validation:** Builds the generated project and verifies `dist/index.html`, `dist/blog/index.html`, and `dist/blog/first-post/index.html`.
- **Maintenance:** Keep the Astro scripts and generated output paths covered by the CLI smoke tests.
- **Removal:** Archive the recipe migration, remove its template and registry entry, and update discovery and packed-package tests.

## Static

- **Command:** `whyi start static <directory>`
- **Stack:** Astro static site
- **Purpose:** A minimal general-purpose static website with home and about pages.
- **Requirements:** Node.js 22.19 or newer and npm 9.6.5 or newer.
- **Validation:** Builds the generated project and verifies `dist/index.html` and `dist/about/index.html`.
- **Maintenance:** Keep the Astro scripts and generated output paths covered by the CLI smoke tests.
- **Removal:** Archive the recipe migration, remove its template and registry entry, and update discovery and packed-package tests.

## API

- **Command:** `whyi start api <directory>`
- **Stack:** Dependency-free Node.js HTTP server
- **Purpose:** A minimal API with a `/health` endpoint and native Node.js test tooling.
- **Requirements:** Node.js 22.19 or newer and npm 9.6.5 or newer.
- **Validation:** Builds the generated project and verifies `dist/server.mjs`.
- **Maintenance:** Keep the health endpoint, native build script, and server smoke test covered.
- **Removal:** Archive the recipe migration, remove its template and registry entry, and update discovery and packed-package tests.

## Web

- **Command:** `whyi start web <directory>`
- **Stack:** Vite browser application
- **Purpose:** A minimal interactive web application with native development, build, and preview scripts.
- **Requirements:** Node.js 22.19 or newer and npm 9.6.5 or newer.
- **Validation:** Builds the generated project and verifies `dist/index.html`.
- **Maintenance:** Keep the Vite scripts, entry page, and build output smoke-tested.
- **Removal:** Archive the recipe migration, remove its template and registry entry, and update discovery and packed-package tests.

## Docs

- **Command:** `whyi start docs <directory>`
- **Stack:** Astro static documentation site
- **Purpose:** A small documentation site with a home page and getting-started guide.
- **Requirements:** Node.js 22.19 or newer and npm 9.6.5 or newer.
- **Validation:** Builds the generated project and verifies `dist/index.html` and `dist/guides/getting-started/index.html`.
- **Maintenance:** Keep the Astro scripts and generated guide output paths smoke-tested.
- **Removal:** Archive the recipe migration, remove its template and registry entry, and update discovery and packed-package tests.

## CLI

- **Command:** `whyi start cli <directory>`
- **Stack:** Dependency-free Node.js command-line program
- **Purpose:** A small executable with native build and test scripts.
- **Requirements:** Node.js 22.19 or newer and npm 9.6.5 or newer.
- **Validation:** Builds the generated project and verifies `dist/cli.mjs`.
- **Maintenance:** Keep the entry point and executable build output smoke-tested.
- **Removal:** Archive the recipe migration, remove its template and registry entry, and update discovery and packed-package tests.

Both recipes generate native projects with no whyi runtime dependency. Existing files and partial launch state are protected by the shared launch engine.

## Local Recipe Governance

Local recipes use `.whyi/recipes.json` as a versioned static manifest. Each entry
defines a name, description, in-project template directory, build outputs, and
next steps. The launcher validates names and paths, rejects symbolic links and
template paths outside the project, and applies the same prerequisite, conflict,
partial-state, npm install/build, and output-validation phases as built-in recipes.

Discovery never executes recipe code. Local recipe execution remains limited to
the native `npm install` and `npm run build` operations.
