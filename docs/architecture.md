# Architecture

## Architectural Direction

whyi should be designed as a CLI orchestration system for project launches. Its core responsibility is to convert an explicit project outcome into a validated, native project in a target directory.

The architecture separates:

- Command interpretation.
- Launch planning.
- Environment discovery.
- Recipe selection.
- Filesystem and conflict handling.
- Ecosystem command execution.
- Result validation.
- User-facing guidance.

This separation keeps whyi opinionated without coupling generated projects to whyi itself.

## System Overview

```text
Developer
   |
   v
CLI
   |
   v
Launch Coordinator
   |-> Environment Inspector
   |-> Recipe Registry
   |-> Launch Planner
   |-> Filesystem Guard
   |-> Ecosystem Adapter
   |-> Result Validator
   |
   v
Native Project Files
```

The launch coordinator owns the sequence of a start operation. Specialized components provide plans and execute the plan; the coordinator is responsible for ensuring that a high-level request produces a consistent outcome.

## Core Concepts

### Project Outcome

A project outcome identifies the kind of project the developer wants, such as a blog, static site, web application, or API.

The outcome may include a small set of launch-time selections, but it should not expose every framework implementation detail. Recipe names and aliases must be stable enough for repeatable documentation and scripts.

### Recipe

A recipe is a complete, tested definition of how to launch one project outcome.

A recipe describes:

- The requested project archetype.
- Required local capabilities.
- Recommended framework or ecosystem choices.
- The native operations needed to create the project.
- Required or optional launch-time inputs.
- Expected project structure and files.
- Validation and smoke-test expectations.
- Run, develop, and stop guidance.

A recipe must not require generated projects to import or execute whyi runtime code.

### Launch Plan

A launch plan is an ordered description of the actions required to create a project.

The plan should expose:

- Target directory.
- Existing-file handling.
- Required prerequisite checks.
- Ecosystem commands or operations.
- Validation steps.
- Post-launch guidance.

When user confirmation is possible, whyi should present an understandable plan before making changes. Execution should consume the plan rather than rediscovering intent during mutation.

### Execution Result

An execution result reports the outcome at the operation level. It should distinguish:

- Project created successfully.
- Prerequisite not available.
- Target directory conflict.
- Ecosystem command failure.
- Validation failure.
- User cancellation.

The result should retain enough context for follow-up guidance and safe retry, without leaking full process environment variables or unrelated machine data.

## Component Responsibilities

### CLI

The CLI is the primary product interface.

Responsibilities include:

- Parsing commands and launch options.
- Resolving help and version information.
- Presenting plans and confirmation prompts.
- Streaming or summarizing ecosystem output appropriately.
- Reporting success, warnings, and actionable failures.
- Returning a stable exit status.

The CLI should not contain recipe-specific setup logic. Recipe behavior belongs in recipe definitions and adapters.

### Launch Coordinator

The launch coordinator manages one project-start operation:

1. Resolve the requested project outcome.
2. Inspect relevant local capabilities.
3. Load and validate the recipe.
4. Prepare a launch plan.
5. Apply filesystem safety rules.
6. Request confirmation when required.
7. Execute the plan.
8. Validate the generated project.
9. Produce next-step guidance.

The coordinator is responsible for stopping on conflicts or prerequisite failures rather than continuing in a partially usable state.

### Environment Inspector

The environment inspector discovers only the capabilities needed for the selected recipe.

Typical capabilities include:

- Required runtimes.
- Ecosystem package tools.
- Platform-level tools.
- Existing whyi or project configuration.
- Target-directory accessibility.

Inspection results should be deterministic and explainable. A recipe should be able to describe the expected capability and remedial action for a failed check.

### Recipe Registry

The recipe registry discovers built-in recipes and resolves user-facing names to recipe definitions.

Responsibilities include:

- Listing supported project outcomes.
- Resolving aliases and defaults.
- Loading one canonical recipe for a requested outcome.
- Validating required recipe fields.
- Returning a clear error for unknown or unavailable recipes.

Remote or third-party recipes are not required for the initial architecture. Any future source must pass through the same validation boundary and must not execute discovery-time code.

### Launch Planner

The launch planner combines recipe requirements, environment inspection results, and launch options into an actionable plan.

The planner should:

- Make target and existing-directory behavior explicit.
- Check whether prerequisites are satisfied.
- Determine which operations are mutating.
- Preserve the intended operation order.
- Surface conflicts before mutation.

Planning and execution should be separate so that users can receive a preview and automation can validate the operation without requiring side effects.

### Filesystem Guard

The filesystem guard protects existing work.

Rules include:

- Empty directories may be prepared for supported recipes.
- Existing files require explicit conflict resolution.
- Generated changes must remain within the declared target scope.
- Symlinks, special files, and permission failures must be handled conservatively.
- Cleanup or rollback must be deliberate and visible.

The filesystem guard must operate independently from ecosystem adapters so native tools cannot bypass safety rules.

### Ecosystem Adapter

Ecosystem adapters translate recipe operations into commands or APIs for native project tooling.

Examples include:

- Node.js package and project tooling.
- Python environment and package tooling.
- Language-specific framework scaffolding.
- Static build tooling.

Adapters should:

- Encode tool invocation details.
- Capture process outcome and relevant output.
- Normalize timeout and cancellation behavior.
- Avoid shell-string assembly where structured process arguments are available.
- Preserve native tooling in the generated project.

The adapter layer must remain optional per recipe. Not every operation requires package installation or external tooling.

### Result Validator

The result validator confirms that the launch achieved a usable project shape.

Validation may include:

- Required files and directories.
- Project configuration consistency.
- Dependency manifest presence.
- Successful framework or build smoke checks.
- Local server startup, when the recipe explicitly defines it.

A generated project should be validated without making whyi a runtime dependency. Validators should use the same ecosystem tools a developer would use.

## Filesystem Model

whyi should use a target-directory model with three states:

1. **Empty target:** The normal launch path.
2. **Existing compatible project:** May support inspect or lifecycle operations, but should not trigger automatic reconstruction.
3. **Existing non-compatible directory:** Requires review and explicit resolution.

whyi must not assume that an existing directory with package metadata belongs to a launched recipe. Compatibility should be based on declared recipe markers and native project structure, with conservative defaults.

Generated project files belong to the developer. whyi should avoid reserving directories or hidden metadata unless a specific lifecycle capability cannot work without them.

## Configuration Model

Configuration is expected to have four layers:

1. Built-in recipe defaults.
2. Launcher installation defaults.
3. User-local preferences.
4. Explicit command options.

Later layers override earlier layers. Effective configuration should be visible before a launch makes changes.

No configuration layer should be able to change the filesystem guard's destructive behavior, bypass prerequisite failures, or execute arbitrary setup as an implicit side effect.

The initial implementation may use only built-in defaults and explicit command options. Configuration file support should be introduced only with a stable format and migration plan.

## Error and Recovery Model

Errors should flow through a small set of categories:

- Usage error.
- Unknown recipe.
- Prerequisite failure.
- Conflict or safety refusal.
- Execution failure.
- Validation failure.
- Cancellation.

Each category should have:

- A concise human-readable summary.
- The affected operation or requirement.
- A practical next action.
- A machine-consistent exit status.
- A retry or cleanup rule where applicable.

Partial launches should produce a clear state:

- Before mutation: no project changes.
- During mutation: report progress and retain enough state to explain incomplete work.
- After mutation: distinguish a valid project, a recoverable partial project, and a failed project.

## Security and Trust Boundaries

The launcher should treat project generation as code execution. Native scaffolding tools and package installation can run scripts and modify the target directory.

Architectural safeguards should include:

- Clear preview and confirmation for mutating operations.
- Target-directory scope enforcement.
- No silent elevated-privilege operations.
- No remote recipe execution as part of discovery.
- No secret collection or transmission.
- Explicit handling of environment variables and credentials passed to child processes.
- Package sources and recipe provenance that can be audited.

The core launcher does not need network access for every operation, and local recipes should remain usable when external services are unavailable.

## Observability

Whyi should expose concise operational information:

- Selected recipe.
- Effective launch options.
- Prerequisite status.
- Mutating operations.
- Ecosystem command status.
- Validation status.
- Final success or failure category.

Detailed process output should be available on demand rather than overwhelming the default experience. Diagnostics must redact credentials and avoid persisting machine-sensitive values unnecessarily.

## Non-Goals

The architecture explicitly does not include:

- A long-running whyi server.
- A proprietary runtime or package registry.
- A hosted orchestration service.
- AI planning or code-generation agents.
- Direct editing of existing application code.
- Continuous project synchronization.
- Replacement of native package and framework tooling.

## Evolution Constraints

Future features must preserve these invariants:

- Generated projects remain native and independently usable.
- Existing work is protected by default.
- Recipes are complete launch definitions, not shell-script fragments hidden in the CLI.
- Planning is separate from mutation.
- Ecosystem tooling remains replaceable.
- Failures are actionable and categorized.
- The CLI stays focused on launch and lifecycle outcomes.
