import { blogBuildOutputs, createBlogRecipe, type RecipeFile } from "./blog-recipe.js";
import { createStaticRecipe, staticBuildOutputs } from "./static-recipe.js";
import { apiBuildOutputs, createApiRecipe } from "./api-recipe.js";
import { createWebRecipe, webBuildOutputs } from "./web-recipe.js";
import { createDocsRecipe, docsBuildOutputs } from "./docs-recipe.js";
import { createCliRecipe, cliBuildOutputs } from "./cli-recipe.js";
import { createLibraryRecipe, libraryBuildOutputs } from "./library-recipe.js";
import { createWorkerRecipe, workerBuildOutputs } from "./worker-recipe.js";
import { createScriptRecipe, scriptBuildOutputs } from "./script-recipe.js";
import { createBatchRecipe, batchBuildOutputs } from "./batch-recipe.js";
import { createConverterRecipe, converterBuildOutputs } from "./converter-recipe.js";
import { createGeneratorRecipe, generatorBuildOutputs } from "./generator-recipe.js";
import { createProcessorRecipe, processorBuildOutputs } from "./processor-recipe.js";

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
  nodeMinimum: "22.19.0",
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
  nodeMinimum: "22.19.0",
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
  nodeMinimum: "22.19.0",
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
  name: "library",
  description: "Create and validate a native Node.js library",
  directory: "templates/library",
  maintenance: [
    "Keep the exported module and dist/index.js build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createLibraryRecipe,
  buildOutputs: libraryBuildOutputs,
  buildDescription: "Native Node.js library build",
  nextSteps: ["npm test", "npm run build"],
});

registerTemplate({
  name: "worker",
  description: "Create and validate a native Node.js worker",
  directory: "templates/worker",
  maintenance: [
    "Keep the worker entry point and dist/worker.js build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createWorkerRecipe,
  buildOutputs: workerBuildOutputs,
  buildDescription: "Native Node.js worker build",
  nextSteps: ["npm start", "npm test"],
});

registerTemplate({
  name: "script",
  description: "Create and validate a native Node.js script",
  directory: "templates/script",
  maintenance: [
    "Keep the script entry point and dist/script.js build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createScriptRecipe,
  buildOutputs: scriptBuildOutputs,
  buildDescription: "Native Node.js script build",
  nextSteps: ["npm start", "npm test"],
});

registerTemplate({
  name: "batch",
  description: "Create and validate a native Node.js batch job",
  directory: "templates/batch",
  maintenance: [
    "Keep the batch entry point and dist/batch.js build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createBatchRecipe,
  buildOutputs: batchBuildOutputs,
  buildDescription: "Native Node.js batch build",
  nextSteps: ["npm start", "npm test"],
});

registerTemplate({
  name: "converter",
  description: "Create and validate a native Node.js text converter",
  directory: "templates/converter",
  maintenance: [
    "Keep the converter entry point and dist/converter.js build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createConverterRecipe,
  buildOutputs: converterBuildOutputs,
  buildDescription: "Native Node.js converter build",
  nextSteps: ["npm start", "npm test"],
});

registerTemplate({
  name: "generator",
  description: "Create and validate a native Node.js file generator",
  directory: "templates/generator",
  maintenance: [
    "Keep the generator entry point and dist/generator.js build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createGeneratorRecipe,
  buildOutputs: generatorBuildOutputs,
  buildDescription: "Native Node.js generator build",
  nextSteps: ["npm start", "npm test"],
});

registerTemplate({
  name: "processor",
  description: "Create and validate a native Node.js text processor",
  directory: "templates/processor",
  maintenance: [
    "Keep the processor entry point and dist/processor.js build output smoke-tested.",
  ],
  nodeMinimum: "22.19.0",
  npmMinimum: "9.6.5",
  createFiles: createProcessorRecipe,
  buildOutputs: processorBuildOutputs,
  buildDescription: "Native Node.js processor build",
  nextSteps: ["npm start", "npm test"],
});
