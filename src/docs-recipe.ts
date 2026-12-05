import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RecipeFile } from "./blog-recipe.js";

export function createDocsRecipe(projectName: string, packageName: string): RecipeFile[] {
  const templateDirectory = findTemplateDirectory();
  const replacements = new Map<string, string>([
    ["{{PROJECT_NAME}}", projectName],
    ["{{PACKAGE_NAME}}", packageName],
    ["{{HTML_PROJECT_NAME}}", escapeHtml(projectName)],
  ]);

  return readTemplateFiles(templateDirectory).map(({ path: filePath, contents }) => {
    let rendered = contents;
    for (const [placeholder, value] of replacements) {
      rendered = rendered.replaceAll(placeholder, value);
    }
    return { path: filePath, contents: rendered };
  });
}

export const docsBuildOutputs = [
  "dist/index.html",
  "dist/guides/getting-started/index.html",
];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function findTemplateDirectory(): string {
  const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(currentDirectory, "templates", "docs"),
    path.join(currentDirectory, "..", "templates", "docs"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error("Built-in docs template files were not found.");
}

function readTemplateFiles(
  templateDirectory: string,
  relativeDirectory = "",
): RecipeFile[] {
  const directory = path.join(templateDirectory, relativeDirectory);
  const files: RecipeFile[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      files.push(...readTemplateFiles(templateDirectory, relativePath));
    } else if (entry.isFile()) {
      files.push({
        path: relativePath.split(path.sep).join("/"),
        contents: readFileSync(path.join(templateDirectory, relativePath), "utf8"),
      });
    }
  }
  return files;
}
