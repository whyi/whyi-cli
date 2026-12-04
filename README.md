# whyi

An opinionated project launcher that creates native projects with curated defaults.

## Usage

```bash
pnpm install
pnpm run build
node dist/index.js start blog ./my-blog
```

`whyi start blog <directory>` creates a static Astro blog, installs its dependencies
with npm, runs the production build, and checks that the home, blog index, and sample
post were generated. The target must be empty or not exist.

## Requirements

- Node.js 22.19 or newer
- npm 9.6.5 or newer
- Network access to install the Astro dependency

After launch, run `npm run dev` in the generated project. Add posts as Astro pages under
`src/pages/blog/`.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success or help displayed |
| 2 | Invalid command usage |
| 3 | Missing prerequisite |
| 4 | Target conflict |
| 5 | Setup or build command failed |
| 6 | Generated project validation failed |
| 7 | Operation cancelled |
