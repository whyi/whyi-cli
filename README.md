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
    "sourceBundleFile": "./plans.bundle.json",
    "auditBundleFile": "./audits.bundle.json",
    "requireSignedAuditBundles": true,
    "auditPublicKeyPemFile": "./audit-public-key.pem",
    "auditKeyringFile": "./audit-keyring.json",
    "auditChainFile": "./audit.chain.json"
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

Compare saved audit bundles:

```bash
whyi config compare-audit-bundles ./left.bundle.json ./right.bundle.json
```

Compare two saved audit snapshots:

```bash
whyi config compare-audits ./left.json ./right.json
```

Verify a bundle of saved configuration audits:

```bash
whyi config verify-audit-bundle ./audits.bundle.json
```

Sign a saved configuration audit bundle:

```bash
whyi config sign-audit-bundle ./audits.bundle.json --private-key ./audit-private-key.pem --output ./audits.signed.bundle.json
```

Verify a signed bundle against a trusted public key:

```bash
whyi config verify-audit-bundle ./audits.signed.bundle.json --public-key ./audit-public-key.pem
```

Create and verify a named Ed25519 key ring:

```bash
whyi config create-audit-keyring --public-key ./audit-public-key.pem --key-id release-2026 --output ./audit-keyring.json
whyi config sign-audit-bundle ./audits.bundle.json --private-key ./audit-private-key.pem --key-id release-2026 --output ./audits.signed.bundle.json
whyi config verify-audit-bundle ./audits.signed.bundle.json --keyring ./audit-keyring.json
whyi config rotate-audit-keyring ./audit-keyring.json --public-key ./audit-public-key-next.pem --key-id release-2027 --output ./audit-keyring.rotated.json
```

Verify or compare audit key rings:

```bash
whyi config verify-audit-keyring ./audit-keyring.json
whyi config compare-audit-keyrings ./audit-keyring.json ./audit-keyring.rotated.json
whyi config retire-audit-key ./audit-keyring.rotated.json --key-id release-2025 --output ./audit-keyring.retired.json
whyi config audit-keyring-status ./audit-keyring.retired.json
```

Create and verify append-only configuration audit chains:

```bash
whyi config create-audit-chain ./left.json --output ./audit.chain.json
whyi config append-audit-chain ./audit.chain.json ./right.json --output ./audit.chain.appended.json
whyi config verify-audit-chain ./audit.chain.appended.json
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

Lifecycle commands recognize blog, static, API, and web projects from native
`package.json` structure and do not add whyi metadata to the project.

List the built-in project types with:

```bash
whyi templates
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
