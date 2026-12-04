import { readFileSync, readdirSync } from "node:fs";
import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { RecipeFile } from "./blog-recipe.js";
import type { TemplateDefinition } from "./template-registry.js";

interface LocalRecipeManifest {
  version: 1;
  recipes: Array<{
    name: string;
    description: string;
    templateDirectory: string;
    buildOutputs: string[];
    nextSteps: string[];
  }>;
}

export class LocalRecipeError extends Error {
  constructor(message: string, readonly filePath: string) {
    super(message);
    this.name = "LocalRecipeError";
  }
}

export async function loadLocalRecipes(cwd = process.cwd()): Promise<TemplateDefinition[]> {
  const manifestPath = path.join(cwd, ".whyi", "recipes.json");
  let contents: string;
  try {
    contents = await readFile(manifestPath, "utf8");
  } catch (error) {
    if (isFileSystemError(error) && error.code === "ENOENT") {
      return [];
    }
    throw new LocalRecipeError(
      `Unable to read local recipe manifest at ${manifestPath}: ${(error as Error).message}`,
      manifestPath,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch (error) {
    throw new LocalRecipeError(
      `Invalid JSON in local recipe manifest at ${manifestPath}: ${(error as Error).message}`,
      manifestPath,
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new LocalRecipeError(
      `Local recipe manifest at ${manifestPath} must be a JSON object.`,
      manifestPath,
    );
  }

  const object = parsed as Record<string, unknown>;
  if (object.version !== 1) {
    throw new LocalRecipeError(
      `Unsupported local recipe manifest version ${String(object.version)} at ${manifestPath}. Supported version is 1.`,
      manifestPath,
    );
  }
  if (!Array.isArray(object.recipes) || object.recipes.length > 100) {
    throw new LocalRecipeError(
      `Local recipe manifest at ${manifestPath} must contain a "recipes" array with at most 100 entries.`,
      manifestPath,
    );
  }

  const names = new Set<string>();
  const result: TemplateDefinition[] = [];
  for (const [index, entry] of (object.recipes as unknown[]).entries()) {
    const manifest = validateRecipeEntry(entry, index, manifestPath);
    if (names.has(manifest.name)) {
      throw new LocalRecipeError(
        `Duplicate local recipe name "${manifest.name}" at ${manifestPath}.`,
        manifestPath,
      );
    }
    names.add(manifest.name);

    const templateDirectory = path.resolve(cwd, manifest.templateDirectory);
    if (!isWithinDirectory(cwd, templateDirectory)) {
      throw new LocalRecipeError(
        `Local recipe "${manifest.name}" templateDirectory must stay inside ${cwd}.`,
        manifestPath,
      );
    }
    await validateTemplateTree(templateDirectory, manifest.name, manifestPath);

    result.push({
      name: manifest.name,
      description: manifest.description,
      directory: manifest.templateDirectory,
      maintenance: ["Review local template files and keep build outputs smoke-tested."],
      buildDescription: "Local recipe build",
      nodeMinimum: "22.19.0",
      npmMinimum: "9.6.5",
      buildOutputs: manifest.buildOutputs,
      nextSteps: manifest.nextSteps,
      createFiles: (projectName, packageName) =>
        createLocalRecipeFiles(templateDirectory, projectName, packageName),
    });
  }

  return result;
}

function validateRecipeEntry(
  entry: unknown,
  index: number,
  manifestPath: string,
): LocalRecipeManifest["recipes"][number] {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new LocalRecipeError(
      `Local recipe entry ${index} at ${manifestPath} must be a JSON object.`,
      manifestPath,
    );
  }
  const object = entry as Record<string, unknown>;
  const allowed = new Set([
    "name",
    "description",
    "templateDirectory",
    "buildOutputs",
    "nextSteps",
  ]);
  const unknown = Object.keys(object).find((key) => !allowed.has(key));
  if (unknown) {
    throw new LocalRecipeError(
      `Unknown field "${unknown}" in local recipe entry ${index} at ${manifestPath}.`,
      manifestPath,
    );
  }

  for (const key of ["name", "description", "templateDirectory"] as const) {
    if (typeof object[key] !== "string" || object[key].trim() === "") {
      throw new LocalRecipeError(
        `Local recipe entry ${index} field "${key}" must be a non-empty string.`,
        manifestPath,
      );
    }
  }
  if (!/^[a-z][a-z0-9-]{0,63}$/.test((object.name as string).trim())) {
    throw new LocalRecipeError(
      `Local recipe name "${String(object.name)}" must contain only lowercase letters, digits, and hyphens.`,
      manifestPath,
    );
  }
  if (!Array.isArray(object.buildOutputs) || object.buildOutputs.length === 0 ||
      !object.buildOutputs.every((value) => typeof value === "string" && isSafeRelativePath(value))) {
    throw new LocalRecipeError(
      `Local recipe "${String(object.name)}" buildOutputs must be a non-empty array of safe relative paths.`,
      manifestPath,
    );
  }
  if (!Array.isArray(object.nextSteps) ||
      !object.nextSteps.every((value) => typeof value === "string" && value.trim() !== "")) {
    throw new LocalRecipeError(
      `Local recipe "${String(object.name)}" nextSteps must be an array of non-empty strings.`,
      manifestPath,
    );
  }

  return {
    name: (object.name as string).trim(),
    description: (object.description as string).trim(),
    templateDirectory: (object.templateDirectory as string).trim(),
    buildOutputs: object.buildOutputs as string[],
    nextSteps: object.nextSteps as string[],
  };
}

async function validateTemplateTree(
  directory: string,
  recipeName: string,
  manifestPath: string,
): Promise<void> {
  let entries;
  try {
    const directoryStat = await lstat(directory);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
      throw new Error("not a directory");
    }
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    throw new LocalRecipeError(
      `Local recipe "${recipeName}" templateDirectory is missing or unsafe: ${directory}`,
      manifestPath,
    );
  }

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    const stat = await lstat(entryPath);
    if (stat.isSymbolicLink()) {
      throw new LocalRecipeError(
        `Local recipe "${recipeName}" cannot contain symbolic links: ${entryPath}`,
        manifestPath,
      );
    }
    if (entry.isDirectory()) {
      await validateTemplateTree(entryPath, recipeName, manifestPath);
    } else if (!entry.isFile()) {
      throw new LocalRecipeError(
        `Local recipe "${recipeName}" contains unsupported file type: ${entryPath}`,
        manifestPath,
      );
    }
  }
}

function createLocalRecipeFiles(
  templateDirectory: string,
  projectName: string,
  packageName: string,
): RecipeFile[] {
  const replacements = new Map<string, string>([
    ["{{PROJECT_NAME}}", projectName],
    ["{{PACKAGE_NAME}}", packageName],
    ["{{HTML_PROJECT_NAME}}", escapeHtml(projectName)],
    ["{{PROJECT_NAME_JSON}}", JSON.stringify(projectName)],
  ]);
  return readTemplateFiles(templateDirectory, "", replacements);
}

function readTemplateFiles(
  templateDirectory: string,
  relativeDirectory: string,
  replacements: Map<string, string>,
): RecipeFile[] {
  const directory = path.join(templateDirectory, relativeDirectory);
  const entries = readdirSync(directory, { withFileTypes: true });
  const files: RecipeFile[] = [];
  for (const entry of entries) {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      files.push(...readTemplateFiles(templateDirectory, relativePath, replacements));
    } else if (entry.isFile()) {
      let contents = readFileSync(path.join(templateDirectory, relativePath), "utf8");
      for (const [placeholder, value] of replacements) {
        contents = contents.replaceAll(placeholder, value);
      }
      files.push({
        path: relativePath.split(path.sep).join("/"),
        contents,
      });
    }
  }
  return files;
}

function isSafeRelativePath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || path.isAbsolute(trimmed)) {
    return false;
  }
  return !trimmed.split(/[\\/]/).some((segment) => segment === ".." || segment === ".");
}

function isWithinDirectory(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isFileSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}
