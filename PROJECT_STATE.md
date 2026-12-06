# Project State

## Vision

whyi is an opinionated project launcher, not an AI coding assistant and not a package manager.

The primary product experience is:

```text
whyi start blog
```

An invocation should move a developer from an empty folder to a working project as quickly as possible. The MVP prioritizes time to first run, coherent opinionated defaults, clear results, local-first behavior, ecosystem composability, and protection of existing work.

## Roadmap

The roadmap begins with an end-to-end project launch, then expands only as the core becomes reliable:

1. Define the CLI and launch behavior contract.
2. Implement one validated blog launch.
3. Package the blog as an in-repository template.
4. Improve launch reliability and filesystem safety.
5. Add additional project recipes.
6. Add personal configuration.
7. Add optional lifecycle convenience.
8. Add governed recipe extensibility.
9. Harden installation and release workflows.
10. Complete the independently releasable MVP.

Deployment, AI assistance, package management, hosted services, graphical interfaces, and a broad template marketplace are outside the roadmap's current MVP direction.

## Architecture Decisions

- TypeScript is used for the CLI implementation.
- pnpm is used for repository dependency management.
- Commander.js is used for command parsing.
- The CLI is responsible for command interpretation and user-facing output.
- Launch planning and filesystem safety are kept separate from the generated project.
- Existing non-empty directories are not modified or overwritten.
- The first recipe is built in rather than remotely downloaded.
- Generated projects remain native projects and do not require whyi runtime code.
- External ecosystem tools are orchestrated with structured process arguments.
- Validation distinguishes usage, prerequisite, conflict, execution, validation, and cancellation failures.
- The architecture favors a small recipe set over a template marketplace.

## Current Milestone

Milestone 15 is complete:

- A static public landing page is available in `docs/index.html`.
- The page includes the MVP demo GIF, feature overview, recipe commands, GitHub repository link, and v0.1.0 release link.
- GitHub Pages is enabled from the `docs/` folder on `main`.
- The public landing page is published at `https://www.whyi.net/cli`.

Milestone 16 is complete:

- A Vite-based web application is available through `whyi start web <directory>`.
- The web template includes native dev, build, and preview scripts.
- Launch validation verifies `dist/index.html`.
- The web recipe is included in discovery, lifecycle recognition, package packing, and the public landing page.

Milestone 17 is complete:

- A reusable `platform-smoke` gate checks Node.js and npm prerequisites.
- The gate verifies CLI help/discovery, executable mode, required templates, and npm package contents.
- The gate passes in the Node.js 22.19 / npm 10.8.2 supported smoke environment.

Milestone 18 is complete:

- `whyi doctor` reports Node.js, npm, template, build, and configuration status.

Milestone 19 is complete:

- `whyi build [directory]` and `whyi preview [directory]` run native project scripts.

Milestone 20 is complete:

- Built-in and local launch recipes support `--dry-run`.
- Dry runs show the plan and effective source without changing files or running package commands.

Milestone 21 is complete:

- `whyi update --dry-run [directory]` reports package script and build-output drift.
- Update planning never edits project files.

Milestone 22 is complete:

- HTTPS remote sources can be verified by exact SHA-256 digest.
- Remote verification does not execute or install fetched content.

Milestone 23 is complete:

- Repository `.whyi/team.json` provides team defaults below personal project configuration.

Milestone 24 is complete:

- `whyi usage` provides a telemetry-free local summary and JSON export.

Milestone 25 is complete:

- `whyi/extension-api` exports the stable recipe, config, and local-loader contract.

Milestone 26 is complete:

- `whyi config validate` checks effective configuration and registered template defaults.
- `whyi config init --team` creates `.whyi/team.json` safely without overwriting existing configuration.

Milestone 27 is complete:

- `whyi config migrate --dry-run` previews legacy aliases and missing version fields.
- Migration preview never edits configuration files.

Milestone 28 is complete:

- Team policy supports approved templates and target-directory roots.
- Policy violations are rejected before launch mutation.

Milestone 30 is complete:

- Provenance manifests verify HTTPS, SHA-256, publisher, and CLI compatibility.
- Optional Ed25519 provenance signatures are cryptographically verified.

Milestone 31 is complete:

- `whyi source install` requires explicit `--yes`.
- Verified recipe manifests are written only to `.whyi/recipes.json` and existing manifests are protected.

Milestone 32 is complete:

- Verified remote sources are registered under `.whyi/sources.json`.
- Source registry entries are HTTPS-only and reject duplicate names.

Milestone 33 is complete:

- Provenance drift can be previewed with `source registry refresh --dry-run`.

Milestone 34 is complete:

- Team policy can require signed remote source registration.
- Policy audit exposes signed-source requirements.

Milestone 35 is complete:

- `source registry audit` reports signed trust, provenance drift, and policy violations.
- `doctor` includes remote source trust status.

Milestone 36 is complete:

- `source registry export` emits a shareable JSON snapshot.

Milestone 37 is complete:

- `source registry import` validates snapshots and refuses overwrite unless `--merge` is explicit.

Milestone 38 is complete:

- Source registry imports can require signed entries through CLI or team policy.

Milestone 39 is complete:

- `source registry prune --dry-run` identifies unavailable provenance entries without mutation.

Milestone 40 is complete:

- `source registry lock` creates and verifies SHA-256-locked source registry snapshots.

Milestone 41 is complete:

- Team policy can require `sourceLockFile` validation before launch and config validation.

Milestone 42 is complete:

- Team bootstrap detects existing source locks and adds `sourceLockFile` policy.

Milestone 43 is complete:

- `whyi config audit` combines effective template, target, policy, and source-lock status.

Milestone 44 is complete:

- `whyi source registry resolve <name>` reports registered publisher, URL, digest, and signed status.

Milestone 45 is complete:

- Source resolution enforces a required team source lock before reporting provenance.

Milestone 46 is complete:

- Registered remote sources can produce lock-safe launch dry-run plans.

Milestone 47 is complete:

- Registered source launch plans can be emitted as structured JSON for automation.

Milestone 48 is complete:

- Source launch plans include explicit or effective target directories.

Milestone 49 is complete:

- Source launch plans report target state: missing, empty, conflict, or partial.

Milestone 50 is complete:

- Registered source launch plans include optional recipe names and target state.

Milestone 51 is complete:

- Source launch plans include deterministic SHA-256 manifest fingerprints.

Milestone 52 is complete:

- `source registry verify-fingerprint` validates serialized launch plan JSON fingerprints.

Milestone 53 is complete:

- Tampered launch plan JSON is rejected as a validation failure.

Milestone 54 is complete:

- Save verified source launch plans with overwrite protection.

Milestone 55 is complete:

- Saved source launch plans compare by verified fingerprint.

Milestone 56 is complete:

- Launch plan bundles include versioned metadata and bundle SHA-256 checksums.

Milestone 57 is complete:

- Launch plan bundle checksums are verified and tampered bundles are rejected.

Milestone 58 is complete:

- Bundle plan entries require file names and 64-character fingerprints.

Milestone 59 is complete:

- Bundle plan entries are verified against referenced launch plan files.

Milestone 60 is complete:

- Team policy validates required source lock and source bundle files.

Milestone 61 is complete:

- `whyi config audit` reports source bundle validity and violations.

Milestone 62 is complete:

- Team bootstrap detects existing source lock and source bundle files.

Milestone 63 is complete:

- Config audit JSON includes source bundle validity and SHA-256.

Milestone 64 is complete:

- Team policy JSON exports effective source lock and bundle validity settings.

Milestone 65 is complete:

- `whyi doctor` reports source bundle validity.

Milestone 66 is complete:

- Team policy JSON exports effective source lock and bundle validity settings.

Milestone 67 is complete:

- `whyi config audit --save` creates no-overwrite effective audit snapshots.

Milestone 68 is complete:

- Saved effective config audit snapshots include deterministic fingerprints.

Milestone 69 is complete:

- `whyi config verify-audit <file>` verifies saved audit fingerprints and rejects tampering.

Milestone 70 is complete:

- `whyi config compare-audits` compares verified saved audit snapshots by fingerprint.

Milestone 71 is complete:

- `whyi config bundle-audits` bundles saved effective config audits with checksums.

Milestone 72 is complete:

- Verify bundled config audit files and reject missing or tampered entries.

Milestone 73 is complete:

- Compare saved config audit bundles and reject checksum mismatches.

Scope reset:

- The project is intentionally focused again on simple project template bootstrapping.
- Enterprise team audit-chain, key-ring, signing, and retirement backlog entries are removed from the active roadmap.

Milestone 82 is complete:

- `whyi doctor --json` exposes machine-readable environment and configuration diagnostics.
- JSON includes Node, npm, templates, CLI build, partial state, team policy, and remote registry status.
- Existing text diagnostics remain unchanged.

Milestone 83 is complete:

- `whyi config --json` includes resolved template and target fields.
- Existing source metadata and team policy output remain available.
- Text output and unknown-template validation remain unchanged.

Milestone 84 is complete:

- `whyi init --interactive` prompts for template and target.
- Interactive launch shows a dry-run plan before confirmation.
- `--interactive` refuses combination with `--json`.

Milestone 85 is complete:

- `whyi init` with no arguments reports the configured default plan.
- It resolves template and target from effective configuration.
- Mutation requires dry-run, JSON, or interactive follow-up instead of implicit execution.

Milestone 86 is complete:

- `whyi check-target [directory]` inspects launch targets read-only.
- Text and JSON outputs report missing, empty, conflict, and partial states.
- Usability and existing target conflicts are surfaced without mutation.

Milestone 87 is complete:

- `whyi template <name>` reports single-template details.
- Text and JSON include prerequisites, build outputs, maintenance guidance, and next steps.
- Unknown template names return explicit usage guidance.

Milestone 88 is complete:

- `whyi template <name> --check` reports prerequisite readiness.
- Node.js and npm versions are compared with template minimums.
- Text and JSON readiness output use prerequisite exit code `3` when not ready.

Milestone 89 is complete:

- `whyi templates --check` summarizes readiness for the whole built-in registry.
- JSON and text output include Node.js/npm readiness per template.
- Aggregate not-ready status returns prerequisite exit code `3`.

Milestone 90 is complete:

- Added a built-in native CLI tool template.
- CLI template launch uses the same simple lifecycle and build validation.
- Complex launch-plan backlog is excluded from the active MVP scope.
- Support text and JSON output with deterministic exit codes.

Milestone 74 is complete:

- The built-in `docs` template creates a static Astro documentation site.
- Template discovery and the launch command expose `whyi start docs <directory>`.
- README and package metadata use project-name and package-name substitution.

Milestone 75 is complete:

- `whyi init <template> [directory]` creates projects through the existing launch engine.
- Unknown template names fail with template discovery guidance.
- Init supports the same `--dry-run` behavior and documentation.

Milestone 76 is complete:

- `start` and `init` accept `--name` for explicit project metadata.
- Explicit names are used for README substitution and normalized npm package names.
- Invalid control-character names fail before target mutation; directory-derived defaults remain unchanged.

Milestone 77 is complete:

- `whyi status [directory]` reports partial launch template and phase.
- `whyi doctor` reports partial state in the current directory and recovery guidance.
- Partial recovery inspection remains read-only and does not overwrite project files.

Milestone 78 is complete:

- `whyi status` recognizes generated docs projects.
- Status and launch success report template-specific next steps.
- Lifecycle documentation includes docs and next-step guidance.

Milestone 79 is complete:

- `whyi templates --json` exposes machine-readable template metadata.
- JSON includes name, description, directory, build outputs, and next steps.
- Existing text discovery remains unchanged for normal CLI use.

Milestone 80 is complete:

- `init` and built-in `start` commands support JSON launch dry runs.
- JSON plans expose template, target, project/package names, file count, outputs, and target state.
- `--json` requires `--dry-run`; text dry-run output remains unchanged.

Milestone 81 is complete:

- `whyi status [directory] --json` outputs machine-readable project metadata.
- JSON includes type, package, development command, partial state, and next steps.
- Existing text status output remains unchanged.

Milestone 77 is in progress:

- Report partial launch state from `whyi status`.
- Include partial phase and recovery guidance in `whyi doctor`.
- Keep partial-project recovery read-only and non-destructive.

Milestone 69 is complete:

- `whyi config verify-audit <file>` verifies saved audit fingerprints and rejects tampering.

Milestone 65 is complete:

- `whyi doctor` reports source bundle validity.

Milestone 66 is complete:

- Team policy JSON exports effective source lock and bundle validity settings.

Milestone 67 is complete:

- `whyi config audit --save` creates no-overwrite effective audit snapshots.

Milestone 65 is complete:

- `whyi doctor` reports source bundle validity.

Milestone 66 is complete:

- Team policy JSON exports effective source lock and bundle validity settings.

Milestone 67 is complete:

- `whyi config audit --save` creates no-overwrite effective audit snapshots.

Milestone 68 is in progress:

- Add deterministic fingerprints to saved effective config audit snapshots.

Milestone 65 is complete:

- `whyi doctor` reports source bundle validity.

Milestone 66 is complete:

- Team policy JSON exports effective source lock and bundle validity settings.

Milestone 67 is in progress:

- Save configuration audit snapshots without overwriting existing files.

Milestone 59 is in progress:

- Validate launch plan bundle entries against the source files they reference.

Milestone 51 is complete:

- Source launch plans include a deterministic SHA-256 manifest fingerprint.

Milestone 49 is complete:

- Source launch plans report target state: missing, empty, conflict, or partial.

Milestone 50 is in progress:

- Include optional recipe names in remote source registry and launch plans.

Milestone 48 is complete:

- Source launch plans include an explicit or effective target directory.

Milestone 48 is in progress:

- Include an explicit or effective target directory in registered source launch plans.

Milestone 47 is in progress:

- Emit lock-safe source launch plans as JSON for automation.

Milestone 46 is in progress:

- Provide lock-safe remote source launch dry-run plans.

Milestone 46 is in progress:

- Add source lock-aware launch resolution for explicitly selected remote sources.

Milestone 44 is in progress:

- Resolve registered source names to publisher, URL, digest, and signature status.

- Add combined effective configuration and source-lock audit.

Milestone 41 is in progress:

- Team policy can require a source lock file before launch or configuration validation.

Milestone 38 is complete:

- Imported source registries can require signed entries through CLI or team policy.

Milestone 39 is complete:

- `source registry prune --dry-run` identifies unavailable provenance entries without mutation.

Milestone 40 is in progress:

- Add `source registry lock` to create and verify reproducible source registry snapshots.

Milestone 40 is in progress:

- Add a source registry lock snapshot for reproducible team trust checks.

Milestone 37 is in progress:

- Import remote source snapshots with strict JSON validation and overwrite protection.

Milestone 36 is in progress:

- Export remote source registry metadata as a JSON snapshot.

Milestone 34 is in progress:

- Require signed remote source registration through team policy.

Milestone 33 is complete:

- `whyi source registry refresh --dry-run` reports unchanged, changed, or unavailable provenance.
- Registry refresh performs no writes.

Milestone 32 is in progress:

- Manage opt-in verified remote sources under `.whyi/sources.json`.

Milestone 31 is in progress:

- Install a verified remote recipe manifest only with explicit `--yes`.
- Refuse existing local recipe manifests instead of overwriting them.

Milestone 29 is complete:

- `whyi config policy` reports effective policy and violations in text or JSON.
- `whyi doctor` includes team policy audit status.

Milestone 29 is in progress:

- Add `whyi config policy` for effective policy and violation audits.

### Milestone 29: Team Policy Audit

- Add `whyi config policy` for effective team policy reporting.
- Validate policy alongside effective configuration in `whyi doctor`.
- Include policy source and remediation guidance in JSON output.
- **Depends on:** Milestone 28.
- **Exit criteria:** Teams can inspect enforced policy without changing configuration or project files.

Milestone 28 is complete:

- Team policy supports approved templates and target-directory roots.
- Launches are rejected before mutation when personal choices violate team policy.

### Milestone 27: Configuration Migration Preview

- Detect legacy configuration keys and missing version fields.
- Provide `whyi config migrate --dry-run` without changing files.
- Preserve personal and team configuration precedence.
- **Depends on:** Milestone 26.
- **Exit criteria:** Migration plans are explicit, deterministic, and never mutate configuration implicitly.

Milestone 26 is in progress:

- Add `whyi config validate` for effective team/project configuration checks.
- Add `whyi config init --team` to create a safe, non-overwriting team configuration template.

## Completed Milestones

Milestone 1:

- The `whyi start blog <directory>` command exists.
- Node.js 22.19+ and npm 9.6.5+ prerequisites are checked before changes.
- A concise plan is printed before creating project files.
- The built-in Astro recipe creates a home page, blog index, sample post, and native npm scripts.
- npm installs dependencies and runs the generated project's production build.
- The launcher verifies the generated static pages and reports next steps.
- Non-empty, non-directory, and symlink targets are refused; filesystem errors are classified.
- CLI tests cover the recipe, prerequisites, conflicts, build failures, help, and usage exit codes.
- GitHub Actions runs the build and CLI tests on Node.js 22.

Milestone 2:

- A central template registry provides lookup and enumeration for built-in project templates.
- The Astro blog is registered as the `blog` template in the registry.
- Launch execution resolves the selected template through the registry instead of importing recipe-specific setup into the command implementation.
- The template contract defines metadata, prerequisites, file generation, build outputs, and next-step guidance for future templates.
- Registry and CLI tests verify the blog registration and that unregistered template names remain unavailable.

Milestone 4:

- The built-in blog files are stored inside the repository.
- Template placeholders generate project-specific README and package metadata.
- The package build includes the blog template in the distributable CLI.

Milestone 5:

- Launch phases use reusable target, file-generation, and output-validation helpers.
- Partial project state is recorded and detected across install, build, and validation failures.

Milestone 6:

- The CLI package exposes a working `whyi` executable.
- Distribution contents include compiled CLI files and the built-in blog template.
- Package, build, and local pack verification are documented and tested.

Milestone 7:

- A static Astro recipe is registered alongside the blog recipe.
- Static-site launch uses the same launch engine, conflict protections, and partial-state handling.

Milestone 8:

- Recipe discovery is available through `whyi templates` and `whyi start --help`.
- Registry metadata includes template location and maintenance guidance.
- Built-in recipe choices and removal expectations are documented in `docs/recipes.md`.

Milestone 9:

- A native Node.js API recipe is registered alongside blog and static recipes.
- The API template includes a health endpoint, build script, start command, and generated-project test.

Milestone 10:

- Personal configuration discovery and precedence are implemented for built-in, user, local, environment, and command values.
- Effective launch configuration is shown before project changes.

Milestone 11:

- Configuration JSON and nested values are validated before launch.
- Unknown keys, unsupported versions, unknown templates, and reset scope are tested.

Milestone 12:

- Existing native projects can be inspected with `whyi status`.
- Existing generated projects can run their native development command with `whyi dev`.

Milestone 13:

- Governed local recipe manifests are loaded from `.whyi/recipes.json`.
- Local recipe paths, names, output paths, and templates are validated.
- Discovery does not execute local recipe code.

Milestone 14:

- Release artifact verification and known-limitations documentation are complete.
- Cross-platform workflow expansion remains deferred until the repository OAuth token has workflow scope.
- Installation, upgrade, rollback, release gates, and known limitations are documented.

Milestone 15:

- The static landing page is hosted through GitHub Pages.
- The public page links the repository, release, installation flow, demo, and recipes.

Milestone 16:

- A Vite web application recipe is registered alongside blog, static, and API.
- Web launch uses the shared engine and validates `dist/index.html`.

Milestone 17:

- A reusable platform smoke command validates runtime prerequisites, CLI discovery, executable mode, and package contents.

Milestone 18:

- `whyi doctor` provides read-only environment and configuration diagnostics.

Milestone 19:

- `whyi build` and `whyi preview` run native scripts in recognized projects.

Milestone 20:

- Built-in and local launch recipes support `--dry-run`.
- Dry runs print the effective configuration and plan without mutation or package commands.

Milestone 20 is complete:

- Every built-in and local `start` recipe supports `--dry-run`.
- Dry runs print the effective template and target, mutate no files, and run no package commands.

Milestone 21 is complete:

- Read-only update planning detects native package script and build-output drift.

Milestone 22 is complete:

- Remote source verification requires HTTPS and an exact SHA-256 digest.

Milestone 23 is complete:

- Repository team configuration precedence is implemented.

Milestone 24 is complete:

- Telemetry-free local usage summaries are available.

Milestone 25 is complete:

- The stable extension API is exported and documented.

Milestone 22 is complete:

- HTTPS remote source verification requires an exact SHA-256 digest and performs no execution.

Milestone 23 is complete:

- Repository `.whyi/team.json` supplies team defaults.

Milestone 24 is complete:

- `whyi usage` exposes only local, telemetry-free product facts.

Milestone 25 is in progress:

- Publish a stable `whyi/extension-api` package export and document the versioned local extension contract.
- Personal `.whyi.json` overrides team values, and generated projects remain metadata-free.

Milestone 24 is complete:

- `whyi usage` reports a local-only summary with telemetry disabled.

Milestone 19 is complete:

- `whyi build [directory]` runs a recognized project's native build script.
- `whyi preview [directory]` runs a recognized project's native preview script.
- Unsupported scripts return explicit validation guidance.

Milestone 18 is complete:

- `whyi doctor` reports Node.js, npm, template registry, CLI build, and configuration status.
- Diagnostics are read-only and return prerequisite or usage exits for detected failures.

## Repository State

The implementation currently uses:

- TypeScript
- Commander.js
- pnpm
- A central built-in template registry
- A built-in Astro blog recipe with native npm scripts
- Node.js built-in filesystem and process APIs
- Node.js built-in test runner
- GitHub Actions for build and CLI test automation

The generated project remains a native Astro site and has no whyi runtime dependency. The recipe has been verified by installing its dependencies and completing its native production build.

## Known Usage Limitations

- The CLI currently requires an explicit target directory; `whyi start blog` alone is not supported.
- Third-party and remote recipe installation remains outside the current MVP.

## MVP Milestone Backlog
The MVP milestone backlog is complete. The original dependency-ordered sequence is retained below as implementation history.

### Milestone 5: Reliable Launch Engine

- Extract reusable recipe execution and validation phases.
- Improve interruption handling and explicit partial-state recovery.
- Add filesystem race-condition coverage for directory creation and file writes.
- Keep planning, execution, validation, and next-step guidance deterministic.
- **Depends on:** Milestones 1-4.
- **Exit criteria:** Repeated launches have predictable outcomes, conflicts are safe, and failures classify as usage, prerequisite, conflict, execution, validation, or cancellation.

### Milestone 6: CLI Installation and Discovery

- Establish a reliable package installation and command-discovery workflow.
- Document supported local and user-level installation paths.
- Verify `whyi --help`, `whyi start`, and recipe discovery after installation.
- Remove or replace temporary shell-function workarounds.
- **Depends on:** Milestone 5.
- **Exit criteria:** A supported installation exposes a working `whyi` command and a clean-machine smoke test passes.

### Milestone 7: Second Project Recipe

- Select and implement one static-site or web-app archetype.
- Reuse the common recipe execution model rather than duplicating launch logic.
- Add recipe-specific prerequisites, build outputs, smoke tests, and next steps.
- **Depends on:** Milestone 5.
- **Exit criteria:** The second recipe reaches a validated local working state through `whyi start <project-type> <directory>`.

### Milestone 8: Recipe Set and Discovery

- Standardize recipe metadata and public enumeration.
- Add stable help and discovery output for supported project types.
- Document per-recipe choices, prerequisites, maintenance expectations, and removal criteria.
- **Depends on:** Milestone 7.
- **Exit criteria:** Users can discover every supported recipe and understand its required environment without external documentation.

### Milestone 9: Third Project Recipe

- Add one API or backend archetype only after the recipe abstraction is stable.
- Cover native install, build or start, and generated-project smoke validation.
- Keep project ownership and existing-work protections consistent across recipes.
- **Depends on:** Milestones 7 and 8.
- **Exit criteria:** The three curated recipes share launch behavior while retaining isolated recipe-specific setup.

### Milestone 10: Personal Configuration Foundation

- Add local configuration discovery and a documented precedence model.
- Support personal defaults that do not create required whyi metadata in generated projects.
- Report effective configuration before project changes.
- **Depends on:** Milestones 5 and 8.
- **Exit criteria:** Defaults remain the best first-run experience and overrides are visible before launch.

### Milestone 11: Configuration Validation and Migration

- Validate incompatible values, unknown keys, and invalid target settings.
- Add safe reset or migration behavior for supported configuration formats.
- Add actionable remediation for malformed or unreadable configuration.
- **Depends on:** Milestone 10.
- **Exit criteria:** Invalid configuration produces explicit guidance and valid repeated launches remain deterministic.

### Milestone 12: Lifecycle Convenience

- Define scoped lifecycle operations that wrap or report native project commands.
- Add an opt-in status or development command only after existing-project recognition exists.
- Preserve native ecosystem tooling as the source of truth.
- **Depends on:** Milestones 6 and 9.
- **Exit criteria:** Lifecycle commands require no proprietary runtime and unsupported projects receive explicit guidance.

### Milestone 13: Governed Local Extensibility

- Define a stable local recipe format and compatibility metadata.
- Validate recipes before discovery or execution.
- Apply the same filesystem ownership, prerequisite, and validation rules to contributed recipes.
- **Depends on:** Milestones 8 and 11.
- **Exit criteria:** Local recipes can be reviewed and validated without executing arbitrary code during discovery.

### Milestone 14: MVP Release Hardening

- Automate supported-platform smoke tests and release artifact verification.
- Publish installation, upgrade, rollback, and known-limitations documentation.
- Define and test the release acceptance gate across all curated recipes.
- **Depends on:** Milestones 6, 9, 12, and 13.
- **Exit criteria:** A versioned MVP release can be installed, launched, updated, and diagnosed with reproducible evidence.

## Post-MVP Milestone Backlog

The MVP is complete. The following milestones extend whyi only after each previous product boundary is stable.

### Milestone 16: Web Application Recipe

- Add a Vite-based browser application as the fourth built-in recipe.
- Reuse launch planning, filesystem protection, partial-state recovery, and validation.
- Include native dev, build, and preview scripts with a smoke-testable static output.
- **Exit criteria:** `whyi start web <directory>` creates and validates a runnable native web application.

### Milestone 17: Cross-Platform Release Matrix

- Automate Linux, macOS, and Windows build and CLI smoke tests.
- Verify package install and the `whyi` executable on each supported platform.
- Document platform-specific prerequisites and known limitations.
- **Exit criteria:** Every supported platform passes install, discovery, and launch smoke gates.

### Milestone 18: Project Diagnostics

- Add `whyi doctor` for runtime, package tool, project recognition, and configuration checks.
- Redact machine-sensitive values while preserving actionable remediation.
- **Exit criteria:** Diagnostics are read-only and identify a failing prerequisite or unsupported project without making changes.

### Milestone 19: Lifecycle Build and Preview

- Add scoped lifecycle commands for native build and preview operations.
- Preserve native scripts as the source of truth.
- **Exit criteria:** Lifecycle commands work for recognized generated projects and refuse unsupported folders.

### Milestone 20: Interactive Launch Options

- Add opt-in prompts only after an explicit launch plan is shown.
- Support template-specific selection and target confirmation without weakening non-interactive automation.
- **Exit criteria:** Automation remains deterministic while interactive use improves first-run guidance.

### Milestone 21: Update and Migration Guidance

- Detect recipe and package version drift in generated projects.
- Provide inspectable migration plans with no implicit edits.
- **Exit criteria:** Updates require explicit scope and do not overwrite customized native project files.

### Milestone 22: Signed Remote Recipes

- Introduce only opt-in signed or verifiable remote recipe sources.
- Preserve discovery-time no-code execution and local filesystem safety.
- **Exit criteria:** Remote recipes prove provenance and compatibility before mutation.

### Milestone 23: Team Configuration

- Add repository-level defaults with explicit precedence over personal defaults.
- Keep generated projects free of required whyi metadata.
- **Exit criteria:** Teams can standardize launch defaults while individuals retain explicit overrides.

### Milestone 24: Telemetry-Free Usage Insights

- Provide local-only launch summaries and no-hosted telemetry.
- Add optional export of anonymized aggregate facts chosen by the user.
- **Exit criteria:** Product insights never collect credentials or project contents.

### Milestone 25: Stable Extension API

- Define a reviewed recipe API, compatibility policy, and versioned manifest.
- Separate built-in, local, and future signed remote recipe trust levels.
- **Exit criteria:** Extensions can be maintained without changing the core launch engine contract.

### Milestone 15: Public Landing Page

- Publish the static landing page through GitHub Pages.
- Keep the page limited to concise product value, demo, repository, release, and install information.
- Verify the published page loads its GIF and stylesheet correctly.
- **Depends on:** Milestone 14.
- **Exit criteria:** `https://www.whyi.net/cli` is publicly reachable and links to the source and release.

### Milestone 26: Team Configuration Integrity

- Add effective configuration validation and safe team bootstrap.
- Prevent overwriting existing team configuration.
- Report the source of effective defaults and unknown templates.
- **Depends on:** Milestone 25.
- **Exit criteria:** Teams can validate or initialize configuration without unsafe mutation.

### Milestone 27: Configuration Migration Preview

- Detect legacy aliases, missing version fields, and nested launch settings.
- Provide a read-only migration preview.
- Preserve team, personal, environment, and explicit-command precedence.
- **Depends on:** Milestone 26.
- **Exit criteria:** Migration plans are explicit and do not change configuration files.

### Milestone 28: Team Policy Enforcement

- Add optional team policy fields for approved templates and target constraints.
- Reject personal overrides that violate team policy before launch.
- Report the effective policy source and remediation.
- **Depends on:** Milestone 27.
- **Exit criteria:** Team policy is checked before mutation and personal overrides remain explicit.
