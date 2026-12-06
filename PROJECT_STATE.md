# Project State

## Current Scope

Whyi is a simple project template launcher.

## Templates

- `blog`: Astro blog
- `static`: Astro static site
- `api`: native Node.js API
- `web`: Vite web application
- `docs`: Astro documentation site
- `cli`: native Node.js CLI
- `library`: native Node.js library

## Behavior

- Generate native project files.
- Refuse non-empty targets and partial launches.
- Install dependencies and run the template build.
- Verify the template build outputs.
- Provide no proprietary runtime dependency in generated projects.

## Completed

- Template registry and built-in launch commands.
- Shared launch engine and partial-state protection.
- Native project lifecycle basics.
- Personal and project-local configuration.
- Built-in blog, static, API, web, docs, CLI, and library templates.

## Next Milestone

Add one more simple native template and stop expanding auxiliary launcher features.

## Next Milestone

### Milestone 91: Library Template

- Add a built-in dependency-free Node.js library template.
- Generate package metadata, a simple exported function, test, and build script.
- Verify `dist/index.js` through the standard launch lifecycle.
