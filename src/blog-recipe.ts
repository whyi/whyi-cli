export interface RecipeFile {
  path: string;
  contents: string;
}

export function createBlogRecipe(projectName: string, packageName: string): RecipeFile[] {
  const htmlProjectName = escapeHtml(projectName);
  const postDate = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date());

  return [
    {
      path: "README.md",
      contents: `# ${projectName}

A small, static blog built with Astro.

## Getting started

\`\`\`sh
npm run dev
\`\`\`

## Build

\`\`\`sh
npm run build
npm run preview
\`\`\`

Add a new page under \`src/pages/blog/\` to publish a post.
`,
    },
    {
      path: ".gitignore",
      contents: `node_modules/
dist/
.astro/
`,
    },
    {
      path: "astro.config.mjs",
      contents: `import { defineConfig } from "astro/config";

export default defineConfig({});
`,
    },
    {
      path: "package.json",
      contents: `${JSON.stringify(
        {
          name: packageName,
          type: "module",
          scripts: {
            dev: "astro dev",
            build: "astro build",
            preview: "astro preview",
          },
          engines: {
            node: ">=22.19.0",
            npm: ">=9.6.5",
          },
          dependencies: {
            astro: "^5.13.5",
          },
        },
        null,
        2,
      )}\n`,
    },
    {
      path: "tsconfig.json",
      contents: `${JSON.stringify(
        {
          extends: "astro/tsconfigs/strict",
          include: [".astro/types.d.ts", "**/*"],
          exclude: ["dist", "node_modules"],
        },
        null,
        2,
      )}\n`,
    },
    {
      path: "src/layouts/SiteLayout.astro",
      contents: `---
interface Props {
  title: string;
  description?: string;
}

const { title, description = "Notes and stories from this blog." } = Astro.props;
---

<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width" />
    <meta name="description" content={description} />
    <title>{title}</title>
  </head>
  <body>
    <header class="site-header">
      <a class="wordmark" href="/">{${JSON.stringify(projectName)}}</a>
      <nav aria-label="Main navigation">
        <a href="/">Home</a>
        <a href="/blog/">Blog</a>
      </nav>
    </header>
    <slot />
    <footer class="site-footer">
      <p>Made with care using Astro.</p>
    </footer>
  </body>
</html>

<style>
  :global(*) {
    box-sizing: border-box;
  }

  :global(body) {
    margin: 0;
    color: #24211f;
    background: #fbf8f2;
    font-family: Georgia, "Times New Roman", serif;
    line-height: 1.65;
  }

  .site-header,
  .site-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    max-width: 60rem;
    margin: 0 auto;
    padding: 1.5rem 1.25rem;
  }

  .wordmark {
    font-size: 1.25rem;
    font-weight: 700;
  }

  nav {
    display: flex;
    gap: 1.25rem;
  }

  a {
    color: inherit;
    text-decoration-color: #bf6d45;
    text-underline-offset: 0.2em;
  }

  .site-footer {
    justify-content: flex-start;
    margin-top: 5rem;
    border-top: 1px solid #e8dfd3;
    color: #655e55;
    font-size: 0.9rem;
  }
</style>
`,
    },
    {
      path: "src/pages/index.astro",
      contents: `---
import SiteLayout from "../layouts/SiteLayout.astro";
---

<SiteLayout title="${htmlProjectName} — Home">
  <main class="home">
    <p class="eyebrow">A small corner of the internet</p>
    <h1>Stories, notes,<br />and ideas.</h1>
    <p class="intro">Welcome to ${htmlProjectName}. Take a look around and stay awhile.</p>
    <a class="button" href="/blog/">Read the blog <span aria-hidden="true">→</span></a>
  </main>
</SiteLayout>

<style>
  .home {
    max-width: 60rem;
    margin: 7rem auto;
    padding: 0 1.25rem;
  }

  .eyebrow {
    color: #a34f2d;
    font-size: 0.85rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  h1 {
    margin: 1rem 0;
    font-size: clamp(3rem, 8vw, 6rem);
    font-weight: 500;
    letter-spacing: -0.06em;
    line-height: 1.02;
  }

  .intro {
    max-width: 34rem;
    color: #655e55;
    font-size: 1.2rem;
  }

  .button {
    display: inline-flex;
    gap: 0.75rem;
    margin-top: 1.5rem;
    padding: 0.7rem 1rem;
    border: 1px solid #24211f;
    border-radius: 0.25rem;
    font-weight: 700;
    text-decoration: none;
  }
</style>
`,
    },
    {
      path: "src/pages/blog/index.astro",
      contents: `---
import SiteLayout from "../../layouts/SiteLayout.astro";
---

<SiteLayout title="Blog — ${htmlProjectName}">
  <main class="content">
    <p class="eyebrow">The journal</p>
    <h1>Latest writing</h1>
    <article>
      <p class="date">${postDate} · 3 min read</p>
      <h2><a href="/blog/first-post/">A beginning, not a blank page</a></h2>
      <p>A few thoughts on starting small, finding a rhythm, and making a place your own.</p>
    </article>
  </main>
</SiteLayout>

<style>
  .content {
    max-width: 46rem;
    margin: 5rem auto;
    padding: 0 1.25rem;
  }

  .eyebrow,
  .date {
    color: #8a7662;
    font-size: 0.9rem;
  }

  h1 {
    margin: 0.5rem 0 3rem;
    font-size: clamp(2.5rem, 6vw, 4rem);
    font-weight: 500;
    letter-spacing: -0.04em;
  }

  article {
    padding: 1.5rem 0;
    border-top: 1px solid #e8dfd3;
  }

  h2 {
    margin: 0.25rem 0;
    font-size: 1.8rem;
  }

  article > p:last-child {
    color: #655e55;
  }

  a {
    text-decoration-color: #bf6d45;
    text-underline-offset: 0.2em;
  }
</style>
`,
    },
    {
      path: "src/pages/blog/first-post.astro",
      contents: `---
import SiteLayout from "../../layouts/SiteLayout.astro";
---

<SiteLayout
  title="A beginning, not a blank page — ${htmlProjectName}"
  description="A welcome note for the first post on ${htmlProjectName}."
>
  <main class="post">
    <a class="back-link" href="/blog/">← All posts</a>
    <p class="date">${postDate}</p>
    <h1>A beginning, not a blank page</h1>
    <p class="lead">Every good publication starts with one idea worth sharing.</p>
    <div class="prose">
      <p>
        This is the first post on ${htmlProjectName}. It is here to show how a finished article
        can look and to give you a place to begin.
      </p>
      <h2>Make it yours</h2>
      <p>
        Edit this page, add a new Astro page in <code>src/pages/blog/</code>, and link to it
        from the blog index. Astro turns these files into fast, static pages.
      </p>
      <p>Thanks for reading. The next story is yours to write.</p>
    </div>
  </main>
</SiteLayout>

<style>
  .post {
    max-width: 46rem;
    margin: 4rem auto;
    padding: 0 1.25rem;
  }

  .back-link {
    color: #8a4c30;
  }

  .date {
    margin-top: 3rem;
    color: #8a7662;
    font-size: 0.9rem;
  }

  h1 {
    margin: 0.5rem 0 1rem;
    font-size: clamp(2.7rem, 7vw, 4.5rem);
    font-weight: 500;
    letter-spacing: -0.05em;
    line-height: 1.05;
  }

  .lead {
    color: #655e55;
    font-size: 1.3rem;
  }

  .prose {
    margin-top: 3rem;
    font-size: 1.1rem;
  }

  .prose h2 {
    margin-top: 2.5rem;
    font-size: 1.7rem;
  }
</style>
`,
    },
  ];
}

export const blogBuildOutputs = [
  "dist/index.html",
  "dist/blog/index.html",
  "dist/blog/first-post/index.html",
];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
