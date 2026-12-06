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
- `resume`: static resume site
- `portfolio`: static portfolio site
- `landing`: minimal static landing page
- `contact`: simple static contact page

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
- Built-in blog, static, API, web, docs, CLI, resume, portfolio, landing, and contact templates.

## Completed Milestone

- Simple portfolio site with project cards and contact section.
- Minimal landing page with one hero section and one CTA.
- Improved built-in static templates with responsive CSS and polished layouts.
- Visual QA regression verifies styled sections and responsive CSS markers.
- Public docs and demo GIF now reflect all 10 curated templates.
- Minimal contact page with name, email, and message fields.

## Visual QA Milestone

- Every curated static template contains styled HTML/CSS.
- Landing, portfolio, resume, contact, static, docs, and web include responsive layout rules.
- Real landing generation and Astro build complete successfully.
- Regression tests verify visual section and CSS markers.
