import { blogBuildOutputs, createBlogRecipe, type RecipeFile } from "./blog-recipe.js";
import { createStaticRecipe, staticBuildOutputs } from "./static-recipe.js";
import { apiBuildOutputs, createApiRecipe } from "./api-recipe.js";
import { createWebRecipe, webBuildOutputs } from "./web-recipe.js";
import { createDocsRecipe, docsBuildOutputs } from "./docs-recipe.js";
import { createCliRecipe, cliBuildOutputs } from "./cli-recipe.js";
import { createResumeRecipe, resumeBuildOutputs } from "./resume-recipe.js";
import { createPortfolioRecipe, portfolioBuildOutputs } from "./portfolio-recipe.js";
import { createLandingRecipe, landingBuildOutputs } from "./landing-recipe.js";
import { createContactRecipe, contactBuildOutputs } from "./contact-recipe.js";

export interface TemplateDefinition {
  name: string;
  description: string;
  directory: string;
  maintenance: readonly string[];
  buildDescription: string;
  nodeMinimum: string;
  npmMinimum: string;
  createFiles(projectName: string, packageName: string): RecipeFile[];
  buildOutputs: readonly string[];
  nextSteps: readonly string[];
}

export class TemplateRegistry {
  private readonly templates = new Map<string, TemplateDefinition>();

  register(template: TemplateDefinition): void {
    if (this.templates.has(template.name)) {
      throw new Error(`Template "${template.name}" is already registered.`);
    }
    this.templates.set(template.name, template);
  }

  get(name: string): TemplateDefinition | undefined {
    return this.templates.get(name);
  }

  list(): TemplateDefinition[] {
    return Array.from(this.templates.values());
  }
}

export const templateRegistry = new TemplateRegistry();

export function registerTemplate(template: TemplateDefinition): void {
  templateRegistry.register(template);
}

export function getTemplate(name: string): TemplateDefinition | undefined {
  return templateRegistry.get(name);
}

export function listTemplates(): TemplateDefinition[] {
  return templateRegistry.list();
}

registerTemplate({
  name: "blog",
  description: "Create and validate a static Astro blog",
  directory: "templates/blog",
  maintenance: [
    "Keep native Astro scripts and build outputs smoke-tested.",
    "Remove only after an archived migration and updated discovery tests.",
  ],
  nodeMinimum: "22.23.4",
  npmMinimum: "9.6.5",
  createFiles: createBlogRecipe,
  buildOutputs: blogBuildOutputs,
  buildDescription: "Astro production build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "static",
  description: "Create and validate a static Astro site",
  directory: "templates/static",
  maintenance: [
    "Keep native Astro scripts and build outputs smoke-tested.",
    "Remove only after an archived migration and updated discovery tests.",
  ],
  nodeMinimum: "22.23.4",
  npmMinimum: "9.6.5",
  createFiles: createStaticRecipe,
  buildOutputs: staticBuildOutputs,
  buildDescription: "Astro production build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "api",
  description: "Create and validate a native Node.js API",
  directory: "templates/api",
  maintenance: [
    "Keep the native server, build script, and health endpoint smoke-tested.",
    "Remove only after an archived migration and updated discovery tests.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createApiRecipe,
  buildOutputs: apiBuildOutputs,
  buildDescription: "Native Node.js API build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "web",
  description: "Create and validate a Vite web application",
  directory: "templates/web",
  maintenance: [
    "Keep Vite scripts and dist/index.html smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createWebRecipe,
  buildOutputs: webBuildOutputs,
  buildDescription: "Vite production build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "docs",
  description: "Create and validate a static documentation site",
  directory: "templates/docs",
  maintenance: [
    "Keep documentation pages and build outputs smoke-tested.",
  ],
  nodeMinimum: "22.23.4",
  npmMinimum: "9.6.5",
  createFiles: createDocsRecipe,
  buildOutputs: docsBuildOutputs,
  buildDescription: "Astro documentation build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "cli",
  description: "Create and validate a native Node.js CLI",
  directory: "templates/cli",
  maintenance: [
    "Keep the CLI entry point and executable build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createCliRecipe,
  buildOutputs: cliBuildOutputs,
  buildDescription: "Native Node.js CLI build",
  nextSteps: ["npm start"],
});

registerTemplate({
  name: "resume",
  description: "Create and validate a static resume site",
  directory: "templates/resume",
  maintenance: [
    "Keep the resume page and dist/index.html build output smoke-tested.",
  ],
  nodeMinimum: "22.23.4",
  npmMinimum: "9.6.5",
  createFiles: createResumeRecipe,
  buildOutputs: resumeBuildOutputs,
  buildDescription: "Astro resume build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "portfolio",
  description: "Create and validate a static portfolio site",
  directory: "templates/portfolio",
  maintenance: [
    "Keep the portfolio page and dist/index.html build output smoke-tested.",
  ],
  nodeMinimum: "22.23.4",
  npmMinimum: "9.6.5",
  createFiles: createPortfolioRecipe,
  buildOutputs: portfolioBuildOutputs,
  buildDescription: "Astro portfolio build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "landing",
  description: "Create and validate a minimal landing page",
  directory: "templates/landing",
  maintenance: [
    "Keep the hero page and dist/index.html build output smoke-tested.",
  ],
  nodeMinimum: "22.23.4",
  npmMinimum: "9.6.5",
  createFiles: createLandingRecipe,
  buildOutputs: landingBuildOutputs,
  buildDescription: "Astro landing page build",
  nextSteps: ["npm run dev"],
});

registerTemplate({
  name: "contact",
  description: "Create and validate a simple contact page",
  directory: "templates/contact",
  maintenance: [
    "Keep the contact form and dist/index.html build output smoke-tested.",
  ],
  nodeMinimum: "22.23.4",
  npmMinimum: "9.6.5",
  createFiles: createContactRecipe,
  buildOutputs: contactBuildOutputs,
  buildDescription: "Astro contact page build",
  nextSteps: ["npm run dev"],
});
