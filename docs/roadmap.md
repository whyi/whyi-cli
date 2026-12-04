# Roadmap

## Roadmap Principles

- Deliver end-to-end project launches before expanding recipe variety.
- Use a single real launch path to establish quality, behavior, and release standards.
- Add project types only when their happy paths are tested and maintainable.
- Treat validation of a generated project as part of completion, not an optional follow-up.
- Avoid public interfaces or configuration formats until there is sufficient evidence to stabilize them.

## Milestone 0: Product Contract

**Outcome:** A clear behavioral contract for project launching.

### Deliverables

- Define the command grammar and project-type naming rules.
- Specify target-folder and existing-worktree behavior.
- Define prerequisite, success, warning, and failure result states.
- Establish first-run output and help text conventions.
- Publish recipe requirements and acceptance criteria.

### Exit criteria

- The behavior of `whyi start <project-type>` is documented for success and failure cases.
- Existing directories are never modified unexpectedly.
- The contract distinguishes launch failures from project-level test or start failures.

## Milestone 1: First Working Launch

**Outcome:** The simplest supported project archetype works from an empty folder.

### Candidate first recipe

- A blog project that uses a conventional, maintained web stack.
- Native project tooling for scaffolding and dependency management.
- A local development server and a minimal initial page.
- A standard run command and clear post-launch guidance.

### Deliverables

- Implement the `start` command flow.
- Detect required runtimes and tools.
- Create the project in a selected folder.
- Execute one validated blog recipe.
- Provide a clear success summary and next-step instructions.
- Prevent overwriting of unexpected existing content.

### Exit criteria

- A clean machine with the declared prerequisites can launch the blog recipe successfully.
- The generated project starts locally without whyi-specific runtime dependencies.
- The generated project can be run and modified with its native tooling.

## Milestone 2: Reliable Launch Engine

**Outcome:** Launches become predictable across supported environments.

### Deliverables

- Introduce a common recipe execution model.
- Improve prerequisite detection and remediation guidance.
- Add structured validation for generated project structure.
- Add plan-before-change behavior.
- Improve interruption, partial-state, and retry handling.
- Add automatic tests for the primary launch flow and filesystem conflicts.

### Exit criteria

- Supported launches have deterministic, inspectable outcomes.
- Common failures are classified and explained consistently.
- Re-running the launcher against a conflicting directory is safe.
- Partial setup can be recognized and resumed or cleaned up deliberately.

## Milestone 3: A Second and Third Recipe

**Outcome:** whyi proves that it is a repeatable launcher, not a single-purpose blog tool.

### Candidate recipes

1. Static site.
2. Web application.
3. API or backend service.

### Deliverables

- Add recipe metadata and discovery.
- Standardize recipe selection and validation.
- Document the choices made by each recipe.
- Add compatibility and smoke tests for every recipe.
- Define the minimum maintenance requirements for removing or archiving a recipe.

### Exit criteria

- Each supported recipe reaches a working local state through the same user experience.
- Recipe-specific behavior is isolated and replaceable.
- Users can discover supported project types without external documentation.

## Milestone 4: Configuration and Personal Defaults

**Outcome:** Experienced users can tailor repeated launches without weakening defaults.

### Deliverables

- Local configuration discovery and precedence rules.
- Optional personal defaults for target folder and launch preferences.
- Explicit reporting of effective configuration.
- Configuration validation and safe migration behavior.
- Documentation for configuration override and reset.

### Exit criteria

- Defaults remain the best first-run experience.
- Overrides are visible before changes are made.
- Invalid or incompatible configuration produces actionable errors.
- Adding configuration does not create required whyi-specific project metadata.

## Milestone 5: Lifecycle Convenience

**Outcome:** whyi becomes useful beyond initial creation.

### Candidate operations

- Start or stop a project through concise commands.
- Inspect project status and launcher compatibility.
- Apply a supported update or migration recipe.
- Export or document the effective project configuration.

### Deliverables

- Define lifecycle command scope and boundaries.
- Preserve native ecosystem operations as the source of truth.
- Validate whether a folder is recognized as an existing whyi launch.
- Design behavior for unsupported, customized, or partially migrated projects.

### Exit criteria

- Lifecycle commands require no proprietary runtime.
- whyi never conceals or replaces the underlying native commands.
- Unsupported lifecycle operations return explicit guidance.

## Milestone 6: Extensibility

**Outcome:** Trusted third parties can contribute or distribute recipes.

### Deliverables

- Define a stable recipe contribution format.
- Establish provenance, validation, and security review requirements.
- Decide whether recipes are built in, locally distributed, or remotely sourced.
- Provide versioning and compatibility rules.
- Add a discovery mechanism with clear trust signals.

### Exit criteria

- Contributed recipes can be reviewed without executing arbitrary code during discovery.
- Recipe installs or updates are signed or otherwise verifiable if remote content is introduced.
- Community contributions cannot bypass filesystem safety or project ownership rules.

## Deferred Work

The following items are intentionally not commitments:

- AI-assisted code creation or editing.
- Hosted project generation.
- A package registry or dependency resolver.
- Proprietary project metadata required at runtime.
- A graphical interface.
- Exhaustive framework coverage.
- Mobile or desktop support before the core CLI and launch engine are reliable.

## Release Sequencing

1. Product contract.
2. One validated blog launch.
3. Reliable launch engine.
4. Two additional project archetypes.
5. Personal configuration.
6. Opt-in lifecycle operations.
7. A governed extensibility model.

Each milestone should remain independently releasable. Later milestones must not delay fixes or quality improvements to earlier launch paths.
