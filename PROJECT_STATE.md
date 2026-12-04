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

Milestone 2 is complete:

- A central template registry provides lookup and enumeration for built-in project templates.
- The Astro blog is registered as the `blog` template in the registry.
- Launch execution resolves the selected template through the registry instead of importing recipe-specific setup into the command implementation.
- The template contract defines metadata, prerequisites, file generation, build outputs, and next-step guidance for future templates.
- Registry and CLI tests verify the blog registration and that unregistered template names remain unavailable.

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
- The documented development invocation is `node dist/index.js start blog <directory>`. A persistent, straightforward installation path for the `whyi` command is not yet documented or verified.
- In a user-local npm setup, `npm link --prefix` failed. A shell function invoking the built CLI was verified as a temporary, session-only workaround.

## Next Milestone

Milestone 3: Reliable Launch Engine.

1. Extract a reusable recipe execution model as additional recipes are introduced.
2. Improve interruption handling and safe recovery from partial project creation.
3. Expand structured validation and filesystem race-condition coverage.
4. Verify the complete launch flow across supported operating systems.
5. Establish and document a reliable CLI installation and command-discovery workflow.
