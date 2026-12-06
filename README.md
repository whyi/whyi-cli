# whyi

An opinionated project launcher that creates native projects with curated defaults.

[View the landing page](https://www.whyi.net/cli)

<p align="center">
  <img src="./docs/assets/whyi-mvp-demo.gif" alt="whyi MVP demo" width="960">
</p>

## Usage

```bash

Preview any launch plan without creating files or installing dependencies:

```bash
whyi start blog ./my-blog --dry-run
```bash
npm install --global whyi
whyi --help
whyi start blog ./my-blog
```

`whyi start blog <directory>` creates a static Astro blog, installs its dependencies
with npm, runs the production build, and checks that the home, blog index, and sample
post were generated. The target must be empty or not exist.

`whyi start static <directory>` creates a basic static Astro site with home and about
pages. It follows the same prerequisite, conflict, install, build, and validation flow.

`whyi start api <directory>` creates a dependency-free Node.js HTTP API with a health
endpoint. It installs, builds, and verifies `dist/server.mjs` through the same launch flow.

`whyi start web <directory>` creates a Vite browser application and verifies
`dist/index.html` after the native production build.

## Personal configuration

Create a project-local `.whyi.json`:

```json
{
  "defaultTemplate": "static",
  "targetDirectory": "./my-site"
}
```

Whyi also reads `~/.config/whyi/config.json` or `$XDG_CONFIG_HOME/whyi/config.json`.
Project-local values override user values. `WHYI_CONFIG_PATH` or `WHYI_CONFIG` can
select another JSON file for the current process. An explicit command directory
always overrides the configured target directory.

Teams can commit `.whyi/team.json`. Precedence is built-in, user, team, project-local,
environment, then explicit command options. Generated projects do not require whyi metadata.

Teams can also enforce launch policy:

```json
{
  "version": 1,
  "policy": {
    "approvedTemplates": ["blog", "static"],
    "targetDirectoryRoot": "./projects",
    "requireSignedRemoteSources": true,
    "sourceLockFile": "./sources.lock.json",
    "sourceBundleFile": "./plans.bundle.json"
  }
}
```

View the effective configuration:

```bash
whyi config
whyi config --json
```

Diagnose the local environment and configuration without changing project files:

```bash
whyi doctor
```

View the local-only usage and privacy summary:

```bash
whyi usage
whyi usage --json
```

For a stable local extension contract, see [Extending whyi](docs/extending.md).

The supported configuration format is JSON version `1`. Unknown keys, unknown
launch keys, unsupported values, and unknown template defaults fail before launch.
Reset only project-local configuration explicitly:

```bash
whyi config reset --local
```

Validate effective configuration or initialize a team default:

```bash
whyi config validate
whyi config init --team
```

If `sources.lock.json` already exists, team bootstrap adds it as `policy.sourceLockFile`.
If `plans.bundle.json` also exists, team bootstrap adds `policy.sourceBundleFile`.

Audit effective team policy:

```bash
whyi config policy
whyi config policy --json
```

Audit effective team configuration and source lock in one view:

```bash
whyi config audit
whyi config audit --json
```

Save a configuration audit snapshot without overwriting:

```bash
whyi config audit --save ./config.audit.json
```

Verify the saved audit fingerprint:

```bash
whyi config verify-audit ./config.audit.json
```

Bundle saved configuration audits:

```bash
whyi config bundle-audits ./left.json ./right.json --output ./audits.bundle.json
```

Compare two saved audit snapshots:

```bash
whyi config compare-audits ./left.json ./right.json
```

Verify a bundle of saved configuration audits:

```bash
whyi config verify-audit-bundle ./audits.bundle.json
```

Verify a saved configuration audit fingerprint:

```bash
whyi config verify-audit ./config.audit.json
```

The audit includes `sourceBundleValid` and `sourceBundleSha256` when a source bundle policy is configured.

Preview legacy configuration migration without editing files:

```bash
whyi config migrate --dry-run
```

## Local recipes

Add governed local recipes under `.whyi/recipes.json`:

```json
{
  "version": 1,
  "recipes": [
    {
      "name": "docs",
      "description": "Create and validate a local docs site",
      "templateDirectory": ".whyi/recipes/docs",
      "buildOutputs": ["dist/index.html"],
      "nextSteps": ["npm run dev"]
    }
  ]
}
```

Template directories must stay inside the project and cannot contain symbolic links.
Discovery reads static JSON and template files only; it never executes recipe code.

Inspect or start an existing generated project through its native tooling:

```bash
whyi status ./my-blog
whyi dev ./my-blog
whyi build ./my-blog
whyi preview ./my-blog
```

Inspect potential recipe drift without editing files:

```bash
whyi update ./my-blog --dry-run
```

Verify a remote source without executing or installing it:

```bash
whyi source verify https://example.com/recipe.json --sha256 <64-character-sha256>
```

Verify a provenance manifest without executing or installing it:

```bash
whyi source provenance ./provenance.json
```

Install a verified provenance source without executing its contents:

```bash
whyi source install ./provenance.json --yes
```

Manage verified remote source registry entries:

```bash
whyi source registry list
whyi source registry add trusted ./provenance.json
whyi source registry remove trusted
```

Preview source provenance drift without updating the registry:

```bash
whyi source registry refresh --dry-run
```

Audit source trust and policy:

```bash
whyi source registry audit
whyi source registry audit --json
```

Export a shareable JSON registry snapshot:

```bash
whyi source registry export
```

Create or verify a reproducible source registry lock:

```bash
whyi source registry lock --write
whyi source registry lock ./sources.lock.json
```

Preview unavailable source entries without removing them:

```bash
whyi source registry prune --dry-run
```

Resolve a registered remote source:

```bash
whyi source registry resolve trusted
```

Verify a source launch plan fingerprint:

```bash
whyi source registry verify-fingerprint ./launch-plan.json
```

Compare two saved launch plans:

```bash
whyi source registry compare-plans ./left.json ./right.json
```

Create a launch plan bundle checksum manifest:

```bash
whyi source registry bundle-plans ./left.json ./right.json --output ./plans.bundle.json
```

Verify a launch plan bundle checksum:

```bash
whyi source registry verify-bundle ./plans.bundle.json
```

Preview a lock-safe registered source launch:

```bash
whyi source registry launch trusted --dry-run
```

For automation, output the lock-safe launch plan as JSON:

```bash
whyi source registry launch trusted --plan-json
```

Add an explicit target directory to the source launch plan:

```bash
whyi source registry launch trusted ./my-project --plan-json
```

Save a launch plan JSON without overwriting existing files:

```bash
whyi source registry launch trusted ./my-project --save-plan ./launch-plan.json
```

Source resolution is blocked when a team source lock differs from the current registry.

Resolve a registered source:

```bash
whyi source registry resolve trusted
```

Import a snapshot into an empty registry or merge it explicitly:

```bash
whyi source registry import ./sources.snapshot.json
whyi source registry import ./sources.snapshot.json --merge
```

Require signed entries during import:

```bash
whyi source registry import ./sources.snapshot.json --require-signed
```

Lifecycle commands recognize blog, static, API, web, and docs projects from native
`package.json` structure and do not add whyi metadata to the project.
`whyi status [directory]` also reports template-specific next steps.
Use `whyi status [directory] --json` for machine-readable project and recovery metadata.

If a launch fails, `whyi status [directory]` reports the partial launch template and phase.
`whyi doctor` reports the partial state in the current directory and provides recovery guidance.
Use `whyi doctor --json` for machine-readable environment, configuration, and registry diagnostics.

List the built-in project types with:

```bash
whyi templates
whyi templates --json
whyi templates --check
whyi templates --check --json
whyi template docs
whyi template docs --json
whyi template docs --check
whyi template docs --check --json
```

Create a project directly with the template alias:

```bash
whyi init docs ./my-docs
whyi init static ./my-site --dry-run
whyi init docs ./output-directory --name "Developer Guide"
whyi init docs ./output-directory --dry-run --json
whyi init --interactive
whyi init docs ./my-docs --interactive
```

Interactive init uses the same launch plan and confirmation flow before changing files.
It cannot be combined with `--json`.

Running `whyi init` with no arguments reports the configured default plan. Use
`whyi init --dry-run --json` to inspect it read-only.

Inspect a launch target without changing it:

```bash
whyi check-target ./my-project
whyi check-target ./my-project --json
```

JSON launch dry runs are read-only and require `--dry-run`; the plan includes target state, project metadata, build outputs, and next steps.

Inspect resolved launcher configuration for scripts and automation:

```bash
whyi config --json
```

For development from a repository checkout:

```bash
pnpm install
pnpm run build
node dist/index.js --help
node dist/index.js start blog ./my-blog
```

To verify the package layout locally:

```bash
npm pack
npm install --global ./whyi-0.2.0.tgz
```

For release acceptance, upgrade, rollback, and known limitations, see
[Release Process](docs/release.md).

## Requirements

- Node.js 22.19 or newer
- npm 9.6.5 or newer
- Network access to install the Astro dependency

After launch, run `npm run dev` in the generated project. Add posts as Astro pages under
`src/pages/blog/`.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success or help displayed |
| 2 | Invalid command usage |
| 3 | Missing prerequisite |
| 4 | Target conflict |
| 5 | Setup or build command failed |
| 6 | Generated project validation failed |
| 7 | Operation cancelled |
