# Release Process

## Current release

- Package version: `0.3.0`
- GitHub tag: `v0.3.0`
- Package: `whyi-0.3.0.tgz`
- Public page: https://www.whyi.net/cli

## Acceptance Gate

Before publishing whyi:

1. Run `pnpm install --frozen-lockfile`.
2. Run `pnpm test` on Node.js 22.19 or newer.
3. Run `pnpm run release-check`.
4. Confirm all built-in templates remain discoverable and launchable.
5. Confirm the package archive contains the CLI, built-in templates, README, and license.

`pnpm run release-check` verifies package metadata, executable permissions on
non-Windows platforms, required distribution files, and the contents of `npm pack`.

## Platform Smoke

Run the reusable platform gate on each supported host:

```bash
pnpm run platform-smoke
```

The smoke check verifies Node.js and npm prerequisites, CLI discovery,
the `whyi` executable mode, and required template files in `npm pack`.

## Installation

Publish or install a generated package tarball:

```bash
npm install --global ./whyi-0.3.0.tgz
whyi --help
```

## Upgrade and Rollback

- Upgrade: install the newer package version over the existing global package.
- Verify: run `whyi --version`, `whyi templates`, and one release smoke launch.
- Rollback: install the previously known-good package tarball with npm.
- Configuration: reset only project-local `.whyi.json` if it is incompatible;
  user configuration is not removed by the normal rollback flow.

## Known Limitations

- A target directory is required unless target configuration supplies one.
- The curated built-in templates are blog, static, API, web, docs, CLI, resume, portfolio, landing, and contact.
- Lifecycle support is limited to native project status, dev, build, and preview commands.
- Remote and signed third-party recipes are outside the MVP.
- Partial launch state requires deliberate cleanup or a fresh target directory.
