# Vision

## Purpose

`whyi` is an opinionated project launcher. It takes a developer from an empty folder to a working project as quickly as possible by assembling a complete, usable starting point from a small command.

The intended experience is:

```text
whyi start blog
```

This command should create a project for a blog, apply a coherent set of defaults, and leave the developer with a runnable local application rather than a collection of disconnected setup instructions.

## What whyi Is

whyi is a CLI-led, project-first launcher that makes strong choices on behalf of the developer.

It is responsible for:

- Understanding project types and their intended starting shape.
- Selecting a coherent stack and development workflow for each project type.
- Creating the initial project structure in the target folder.
- Installing or otherwise resolving the tools required to run the project.
- Providing a clear path from initialization to the first successful run.
- Making later project operations convenient and predictable.

whyi optimizes for momentum. A successful launcher experience means the developer can begin changing application code immediately.

## What whyi Is Not

whyi is not an AI coding assistant:

- It does not generate implementation code through an interactive chat.
- It does not claim ownership of architectural decisions after a project is launched.
- It does not reason over or continuously edit an existing codebase.
- It does not replace source editors, agents, or application frameworks.

whyi is not a package manager:

- It does not compete with npm, pnpm, Yarn, pip, Cargo, or other ecosystem package tools.
- It does not define or maintain language package formats.
- It delegates dependency resolution and installation to the appropriate ecosystem tools.
- It may orchestrate package tooling, but it does not become a package registry or dependency solver.

whyi is not a general-purpose code generator. It should favor a small set of deliberately designed project experiences over exhaustive template marketplaces.

## Goals

### Primary goals

1. **Time to first run:** Move from an empty folder to a working project with the fewest practical commands.
2. **Opinionated defaults:** Choose proven combinations instead of asking the developer to resolve every early decision.
3. **Clear outcomes:** Explain what was created, what is running, and what to do next.
4. **Local-first behavior:** Operate predictably on the developer's machine and avoid unnecessary external dependencies.
5. **Composability:** Let developers use their existing editor, terminal, runtime, and ecosystem tools.
6. **Trust and reversibility:** Make changes visible and avoid destructive actions without explicit intent.

### Success measures

The first release should be measured by outcomes such as:

- A new supported project can reach a successful local start in one launcher command.
- The launcher reports configuration and prerequisite failures in plain language.
- A developer can identify how to modify, run, and stop the launched project.
- Repeated launches do not silently overwrite existing project files.
- The supported launch paths consistently produce working projects in clean environments.

## Principles

### Make the happy path exceptional

The default project type should be complete and immediately usable. Setup prompts and alternatives should appear only when they materially improve the result.

### Prefer a coherent recipe over a collection of flags

A project launcher should define a usable combination of framework, structure, development server, scripts, and conventions. Low-level implementation choices belong to later customization, not to the initial command.

### Be opinionated, not opaque

whyi should state the choices it makes and how to change them. Hidden setup behavior creates unreliable projects and weakens trust.

### Separate launch from ongoing ownership

Once a project is created, the developer owns the files and normal ecosystem tools remain available. whyi should enhance project setup and lifecycle operations without trapping the project inside proprietary formats or workflows.

### Fail early and recover clearly

The launcher should validate prerequisites before making changes when possible. Errors should explain the missing requirement and a practical remedy, while partial setup should leave the developer with a clear recovery path.

### Preserve existing work

An existing folder is not an empty folder. whyi must detect conflicts, explain whether it would modify or add files, and require explicit confirmation before replacing or merging.

### Keep scope intentionally narrow

The quality of a few polished recipes is more valuable than broad, shallow template coverage.

## Scope

### Initial scope

- A command-line interface for starting supported project types.
- A curated set of project recipes.
- Environment and prerequisite detection.
- Project directory preparation and conflict handling.
- Recipe execution through native project and package tooling.
- Post-launch guidance for running and developing the project.
- Local configuration for launcher defaults.

### Supported project direction

The initial roadmap may begin with popular, easy-to-validate project archetypes such as:

- A blog or content site.
- A web application.
- A static site.
- An API or backend service.
- A mobile or desktop application, only after core launcher behavior is stable.

The exact framework choices for each archetype belong in roadmap decisions and recipe specifications, not in this vision.

### Future possibilities

Future releases may support:

- Interactive recipe selection.
- Team or organization presets.
- Reproducible launch profiles.
- Saved personal defaults.
- Project update and migration workflows.
- A plugin or recipe contribution model.

These possibilities must not compromise the launcher-only core. Any extension mechanism should preserve native project ownership and avoid coupling to whyi-specific runtime code.

### Explicit exclusions

- AI-assisted editing or autonomous coding.
- Dependency package management or package hosting.
- A hosted project marketplace.
- A proprietary build system.
- A required whyi background process or daemon.
- Lock-in through required generated framework code or metadata.

## Product Experience

The product should feel like:

1. **Declare an outcome:** Choose a project type.
2. **Verify readiness:** Check local prerequisites.
3. **Create a real project:** Use recognized ecosystem tools to prepare the result.
4. **Validate the result:** Confirm that the project has been created as intended.
5. **Start or guide:** Run the project when appropriate, or show the shortest next command.

The launcher's output should be concise, structured, and action-oriented. It should distinguish successful actions, warnings, and next steps.
