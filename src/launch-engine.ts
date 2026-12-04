import { access, lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface RecipeFile {
  path: string;
  contents: string;
}

export interface TargetState {
  exists: boolean;
  partial: boolean;
}

export const PARTIAL_STATE_FILE = ".whyi-partial.json";

export async function inspectLaunchTarget(
  targetDirectory: string,
): Promise<TargetState> {
  const targetStat = await lstat(targetDirectory);
  if (!targetStat.isDirectory() || targetStat.isSymbolicLink()) {
    const error = new Error("Target is not a directory.");
    (error as NodeJS.ErrnoException).code = "ENOTDIR";
    throw error;
  }

  const entries = await readdir(targetDirectory);
  if (entries.includes(PARTIAL_STATE_FILE)) {
    try {
      await readPartialState(targetDirectory);
      return { exists: true, partial: true };
    } catch {
      return { exists: true, partial: true };
    }
  }
  if (entries.length > 0) {
    const error = new Error("Directory is not empty.");
    (error as NodeJS.ErrnoException).code = "ENOTEMPTY";
    throw error;
  }

  return { exists: true, partial: false };
}

export async function writeRecipeFiles(
  targetDirectory: string,
  targetState: TargetState,
  recipeFiles: readonly RecipeFile[],
  templateName: string,
  isCancelled: () => boolean,
  onCancellation: (operation: string) => void,
): Promise<void> {
  if (targetState.partial) {
    throw new Error("A partial project cannot be overwritten automatically.");
  }

  if (!targetState.exists) {
    await mkdir(targetDirectory, { recursive: true });
  }

  await writeFile(
    path.join(targetDirectory, PARTIAL_STATE_FILE),
    `${JSON.stringify({ template: templateName, phase: "file-creation" }, null, 2)}\n`,
    { encoding: "utf8", flag: "wx" },
  );

  for (const file of recipeFiles) {
    if (isCancelled()) {
      onCancellation("Project file creation");
      return;
    }

    const filePath = path.join(targetDirectory, file.path);
    await mkdir(path.dirname(filePath), { recursive: true });
    if (isCancelled()) {
      onCancellation("Project file creation");
      return;
    }
    await writeFile(filePath, file.contents, { encoding: "utf8", flag: "wx" });
  }
}

export async function markPartialPhase(
  targetDirectory: string,
  templateName: string,
  phase: "dependency-install" | "build" | "validation",
): Promise<void> {
  await writeFile(
    path.join(targetDirectory, PARTIAL_STATE_FILE),
    `${JSON.stringify({ template: templateName, phase }, null, 2)}\n`,
    { encoding: "utf8", flag: "w" },
  );
}

export async function removePartialState(targetDirectory: string): Promise<void> {
  await rm(path.join(targetDirectory, PARTIAL_STATE_FILE), { force: true });
}

export async function readPartialState(
  targetDirectory: string,
): Promise<{ template: string; phase: string }> {
  const contents = await readFile(
    path.join(targetDirectory, PARTIAL_STATE_FILE),
    "utf8",
  );
  return JSON.parse(contents) as { template: string; phase: string };
}

export async function validateBuildOutputs(
  targetDirectory: string,
  outputs: readonly string[],
  isCancelled: () => boolean,
  onCancellation: (operation: string) => void,
): Promise<{ valid: true } | { valid: false; missing?: string }> {
  for (const output of outputs) {
    try {
      await access(path.join(targetDirectory, output));
    } catch (error) {
      if (isFileSystemError(error) && error.code === "ENOENT") {
        return { valid: false, missing: output };
      }
      throw error;
    }

    if (isCancelled()) {
      onCancellation("Project validation");
      return { valid: false };
    }
  }

  return { valid: true };
}

export function isFileSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}
