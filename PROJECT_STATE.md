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
- Rich resume examples include skills, experience, education, and personal projects.
- Portfolio examples include concrete project cards and a theme toggle.
- Landing and contact templates include detailed example copy and theme toggles.

## Visual QA Milestone

- Every curated static template contains styled HTML/CSS.
- Landing, portfolio, resume, contact, static, docs, and web include responsive layout rules.
- Real landing generation and Astro build complete successfully.
- Regression tests verify visual section and CSS markers.
- Curated static output is generated and dist/index.html is non-empty.

## Release Parity Milestone

- v0.3.0 package metadata and archive contain every curated template.
- The repository test suite verifies each template package is present.
- Release and template parity checks pass before publishing.

## Full Template Build Smoke

- All 10 curated templates generate in temporary directories.
- Every generated project validates its declared primary build output.
- HTML/CSS visual markers, package metadata, and conflict protection remain in one regression gate.

## Warning-Free Astro Milestone

- All Astro templates pin Astro 7.4.14 and require Node.js 22.23.4 or newer.
- The regression suite verifies generated static template installation and development-server output contain no npm warnings, deprecated packages, `tsconfck`, warnings, or errors.
- Astro 7.4.14 replaces the Astro 5 dependency chain that installed deprecated `tsconfck@3.1.6`.

## Minimal Launcher Milestone

- The MVP surface is `whyi start <template> <directory>` and `whyi templates`.
- Personal/local configuration, local recipe manifests, lifecycle status, and lifecycle dev commands are out of scope.
- Project creation remains limited to template files, npm dependency installation, native build, and build-output validation.

## Restored 10-Template Milestone

- Blog, static, API, web, docs, CLI, resume, portfolio, landing, and contact are all restored.
- Public docs and template discovery show all 10 built-in templates.
- Static and visual templates retain responsive CSS, scripts, and light/dark theme controls.

## Real Template Build Milestone

- Every built-in template is generated and built with real npm dependencies.
- The docs template uses valid CSS selectors without Astro/LigthningCSS warnings.
- Template build regressions reject deprecated packages and warning output.

## Editable Template Milestone

- Static page navigation and theme behavior share `src/layouts/SiteLayout.astro`.
- Template READMEs explain where to add or remove pages and edit resume/portfolio sections.
- Regression tests verify those editing paths and shared layout behavior.

## Blog Editing Milestone

- Blog header, footer, navigation, and theme toggle are centralized in `src/layouts/SiteLayout.astro`.
- The README documents adding, linking, and removing post pages under `src/pages/blog/`.
- Responsive and dark-mode blog layout behavior is covered by regression tests.

## Polished Resume Milestone

- Resume template follows a minimalist resume structure.
- `src/components`, `src/layouts`, `src/styles.css`, and `src/content` are included in the generated template.
- The resume includes professional experience, education, open-source experience, responsive layout, dark mode, and print CSS.

## Milestone 100: Complete

- The full native build smoke covers blog, static, API, web, docs, CLI, resume, portfolio, landing, and contact.
- The suite validates each template's declared build output in addition to launch success.
- No extra template or auxiliary launcher feature was added.
