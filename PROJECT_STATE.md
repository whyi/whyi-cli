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
- `worker`: native Node.js worker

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
- Built-in blog, static, API, web, docs, CLI, library, and worker templates.

## Next Milestone

### Milestone 92: Worker Template

- Add a built-in dependency-free Node.js worker template.
- Generate package metadata, one worker entry file, test, and build script.
- Verify `dist/worker.js` through the standard launch lifecycle.
