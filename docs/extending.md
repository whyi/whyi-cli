# Local Recipe Governance

Whyi supports a local `.whyi/recipes.json` manifest for in-project recipe
definitions.

Local recipes follow the same launch engine rules as built-in templates:
target safety, prerequisite checks, dependency installation, native build,
and build-output validation.

Discovery is declarative and does not execute recipe code. Recipe names cannot
conflict with built-in template names.
