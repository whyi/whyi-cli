# whyi

Whyi creates native project files from small built-in templates.

```bash
npm install --global whyi
whyi templates
whyi start blog ./my-blog
```

Available templates:

- `blog` — Astro blog
- `static` — Astro static site
- `api` — native Node.js API
- `web` — Vite browser app
- `docs` — Astro documentation
- `cli` — native Node.js CLI

More commands:

```bash
whyi init docs ./my-docs
whyi start docs ./my-docs --dry-run
whyi template docs --check
whyi templates --check
whyi status ./my-docs
whyi doctor
```

Projects are created without a whyi runtime dependency. Existing non-empty directories and partial launches are protected.
