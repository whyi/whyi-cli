# Architecture

Whyi separates the CLI from the launch engine and template definitions.

```text
CLI command
  -> effective configuration
  -> template registry
  -> launch target inspection
  -> template file generation
  -> dependency install
  -> native build
  -> build-output validation
```

The template contract provides:

- Template name and description.
- Template files and placeholder substitution.
- Node.js and npm requirements.
- Build script description and expected output paths.
- Post-launch next steps.

Every generated project is native. Whyi does not add proprietary runtime code
or hidden project ownership metadata.
