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
3. Improve launch reliability and filesystem safety.
4. Add additional project recipes.
5. Add personal configuration.
6. Add optional lifecycle convenience.
7. Add governed recipe extensibility.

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

Milestone 1 is complete:

- The `whyi start blog <directory>` command exists.
- A missing target directory is created recursively.
- A non-empty target directory is refused without modification.
- An empty target directory receives a minimal `README.md`.
- TypeScript builds successfully.
- CLI tests cover successful creation and existing-directory protection.

## Repository State

The implementation currently uses:

- TypeScript
- Commander.js
- pnpm
- Node.js built-in filesystem APIs
- Node.js built-in test runner

The working tree was initialized and the planning documents plus MVP implementation were committed as separate logical commits.

## Next Tasks

1. Run a remote fetch and verify `origin/main` before continuing.
2. Add a meaningful project license and package metadata if required.
3. Improve error handling for file-target conflicts and permission failures.
4. Add plan-before-change output to the `start` command.
5. Add prerequisite detection for the blog recipe.
6. Add one complete, validated blog scaffolding recipe.
7. Validate the generated project with its native build command.
8. Refine help text and stable exit codes.
9. Add CI for build and CLI tests.
