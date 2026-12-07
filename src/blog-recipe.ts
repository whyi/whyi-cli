import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface RecipeFile {
  path: string;
  contents: string;
}

export function createBlogRecipe(projectName: string, packageName: string): RecipeFile[] {
  const templateDirectory = findTemplateDirectory();
  const postDate = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date());
  const replacements = new Map<string, string>([
    ["{{PROJECT_NAME}}", projectName],
    ["{{PACKAGE_NAME}}", packageName],
    ["{{HTML_PROJECT_NAME}}", escapeHtml(projectName)],
    ["{{PROJECT_NAME_JSON}}", JSON.stringify(projectName)],
    ["{{POST_DATE}}", postDate],
  ]);

  return readTemplateFiles(templateDirectory).map(({ path: filePath, contents }) => {
    let rendered = contents;
    for (const [placeholder, value] of replacements) {
      rendered = rendered.replaceAll(placeholder, value);
    }
    return { path: filePath, contents: rendered };
  });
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

function findTemplateDirectory(): string {
  const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(currentDirectory, "templates", "blog"),
    path.join(currentDirectory, "..", "templates", "blog"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error("Built-in blog template files were not found.");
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
