#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import { access, lstat, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command, CommanderError } from "commander";
import { getTemplate } from "./template-registry.js";

const EXIT_CODES = {
  success: 0,
  usage: 2,
  prerequisite: 3,
  conflict: 4,
  execution: 5,
  validation: 6,
  cancelled: 7,
} as const;

let cancellationRequested = false;
let activeChild: ReturnType<typeof spawn> | undefined;

process.on("SIGINT", () => {
  cancellationRequested = true;
  activeChild?.kill("SIGINT");
});

const program = new Command();
program
  .name("whyi")
  .description("An opinionated project launcher")
  .version("0.1.0")
  .showHelpAfterError("(add -h for additional information)")
  .exitOverride();

program
  .command("start")
  .description("Create a new project from a built-in recipe")
  .command("blog")
  .description("Create and validate a static Astro blog")
  .addHelpText(
    "after",
    "\nRequirements: Node.js 22.19+ and npm 9.6.5+.\nThe target must be empty or not exist; dependencies are installed and the production build is verified.",
  )
  .argument("<directory>", "Directory for the new blog")
  .action(async (directory: string) => {
    const template = getTemplate("blog");
    if (!template) {
      console.error("Error: The blog template is not registered.");
      process.exitCode = EXIT_CODES.execution;
      return;
    }

    const targetDirectory = path.resolve(directory);
    let targetExists = true;

    try {
      const targetStat = await lstat(targetDirectory);
      if (!targetStat.isDirectory() || targetStat.isSymbolicLink()) {
        console.error(`Error: Target is not a directory: ${targetDirectory}`);
        process.exitCode = EXIT_CODES.conflict;
        return;
      }

      const existingEntries = await readdir(targetDirectory);
      if (existingEntries.length > 0) {
        console.error(`Error: Directory is not empty: ${targetDirectory}`);
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
    } catch (error) {
      if (!isFileSystemError(error)) {
        throw error;
      }

      if (error.code !== "ENOENT") {
        reportFileSystemError(error, targetDirectory);
        return;
      }

      targetExists = false;
    }

    if (!checkPrerequisites(template.nodeMinimum, template.npmMinimum, template.description)) {
      return;
    }
    if (cancellationRequested) {
      reportCancellation("Project setup", targetDirectory);
      return;
    }

    const projectName = path.basename(targetDirectory) || "my-blog";
    const packageName = toPackageName(projectName);
    const recipeFiles = template.createFiles(projectName, packageName);

    console.log(`Plan: Create and validate an Astro blog at ${targetDirectory}`);
    if (!targetExists) {
      console.log("- Create the target directory");
    }
    console.log(`- Write ${recipeFiles.length} project files`);
    console.log("- Install dependencies with npm");
    console.log("- Run the Astro production build");
    console.log("- Verify generated blog pages");

    try {
      if (!targetExists) {
        await mkdir(targetDirectory, { recursive: true });
      }

      for (const file of recipeFiles) {
        if (cancellationRequested) {
          reportCancellation("Project file creation", targetDirectory);
          return;
        }

        const filePath = path.join(targetDirectory, file.path);
        await mkdir(path.dirname(filePath), { recursive: true });
        if (cancellationRequested) {
          reportCancellation("Project file creation", targetDirectory);
          return;
        }
        await writeFile(filePath, file.contents, { encoding: "utf8", flag: "wx" });
      }
    } catch (error) {
      if (!isFileSystemError(error)) {
        throw error;
      }

      reportFileSystemError(error, targetDirectory);
      return;
    }

    if (cancellationRequested) {
      reportCancellation("Project file creation", targetDirectory);
      return;
    }

    const installResult = await runNpm(
      ["install", "--no-audit", "--no-fund"],
      targetDirectory,
    );
    if (!reportCommandFailure("Dependency installation", installResult, targetDirectory)) {
      return;
    }

    const buildResult = await runNpm(["run", "build"], targetDirectory);
    if (!reportCommandFailure("Astro production build", buildResult, targetDirectory)) {
      return;
    }

    for (const output of template.buildOutputs) {
      try {
        await access(path.join(targetDirectory, output));
      } catch (error) {
        if (!isFileSystemError(error)) {
          throw error;
        }

        if (error.code === "ENOENT") {
          console.error(
            `Error: Project validation failed; expected ${output} was not generated.`,
          );
          process.exitCode = EXIT_CODES.validation;
        } else {
          reportFileSystemError(error, targetDirectory);
        }
        return;
      }

      if (cancellationRequested) {
        reportCancellation("Project validation", targetDirectory);
        return;
      }
    }

    console.log(`Created and validated ${targetDirectory}`);
    console.log("Next steps:");
    console.log(`  cd ${JSON.stringify(path.relative(process.cwd(), targetDirectory) || ".")}`);
    for (const nextStep of template.nextSteps) {
      console.log(`  ${nextStep}`);
    }
  });

try {
  await program.parseAsync();
} catch (error) {
  if (error instanceof CommanderError) {
    process.exitCode =
      error.code === "commander.helpDisplayed" || error.code === "commander.version"
        ? EXIT_CODES.success
        : EXIT_CODES.usage;
  } else {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: Unexpected launch failure: ${message}`);
    process.exitCode = EXIT_CODES.execution;
  }
}

function checkPrerequisites(
  nodeMinimum: string,
  npmMinimum: string,
  templateDescription: string,
): boolean {
  if (!isVersionAtLeast(process.versions.node, nodeMinimum)) {
    console.error(
      `Error: ${templateDescription} requires Node.js ${nodeMinimum.replace(/\.0$/, "")} or newer; found ${process.versions.node}.`,
    );
    process.exitCode = EXIT_CODES.prerequisite;
    return false;
  }

  const npmCheck = spawnSync(npmCommand(), ["--version"], {
    encoding: "utf8",
    shell: process.platform === "win32",
    windowsHide: true,
  });
  if (
    npmCheck.error ||
    npmCheck.status !== 0 ||
    !isVersionAtLeast(npmCheck.stdout, npmMinimum)
  ) {
    console.error(
      `Error: ${templateDescription} requires npm ${npmMinimum} or newer. Install or update npm and try again.`,
    );
    process.exitCode = EXIT_CODES.prerequisite;
    return false;
  }

  return true;
}

function runNpm(args: string[], cwd: string): Promise<ProcessResult> {
  return new Promise((resolve) => {
    const child = spawn(npmCommand(), args, {
      cwd,
      shell: process.platform === "win32",
      stdio: "inherit",
      windowsHide: true,
    });

    activeChild = child;
    child.once("error", (error) => {
      activeChild = undefined;
      resolve({ code: null, signal: null, error });
    });
    child.once("close", (code, signal) => {
      activeChild = undefined;
      resolve({ code, signal });
    });
  });
}

function npmCommand(): string {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function isVersionAtLeast(actualVersion: string, minimumVersion: string): boolean {
  const actualMatch = actualVersion.trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  const minimumMatch = minimumVersion.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!actualMatch || !minimumMatch) {
    return false;
  }

  const actual = actualMatch.slice(1).map(Number);
  const minimum = minimumMatch.slice(1).map(Number);

  for (let index = 0; index < minimum.length; index += 1) {
    const actualPart = actual[index] ?? 0;
    if (actualPart > minimum[index]) {
      return true;
    }
    if (actualPart < minimum[index]) {
      return false;
    }
  }

  return true;
}

interface ProcessResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  error?: Error;
}

function reportCommandFailure(
  operation: string,
  result: ProcessResult,
  targetDirectory: string,
): boolean {
  if (cancellationRequested || result.signal === "SIGINT") {
    reportCancellation(operation, targetDirectory);
    return false;
  }

  if (result.code === 0 && result.signal === null && !result.error) {
    return true;
  }

  if (result.error) {
    console.error(`Error: Could not start ${operation}: ${result.error.message}`);
    process.exitCode = EXIT_CODES.execution;
  } else {
    console.error(
      `Error: ${operation} failed${result.signal ? ` (${result.signal})` : ` with exit code ${result.code}`}. Project files remain at ${targetDirectory}.`,
    );
    process.exitCode = EXIT_CODES.execution;
  }

  return false;
}

function reportCancellation(operation: string, targetDirectory: string): void {
  console.error(
    `Cancelled: ${operation}. Any files already created remain at ${targetDirectory}.`,
  );
  process.exitCode = EXIT_CODES.cancelled;
}

function isFileSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}

function reportFileSystemError(error: NodeJS.ErrnoException, targetDirectory: string): void {
  if (error.code === "ENOTDIR") {
    console.error(`Error: Target is not a directory: ${targetDirectory}`);
    process.exitCode = EXIT_CODES.conflict;
  } else if (error.code === "EEXIST") {
    console.error(
      `Error: A file appeared at the target while creating the project: ${targetDirectory}`,
    );
    process.exitCode = EXIT_CODES.conflict;
  } else if (error.code === "EACCES" || error.code === "EPERM") {
    console.error(
      `Error: Permission denied while creating a project at ${targetDirectory}. Check directory permissions or choose another location.`,
    );
    process.exitCode = EXIT_CODES.execution;
  } else {
    console.error(
      `Error: Unable to create a project at ${targetDirectory}: ${error.message}`,
    );
    process.exitCode = EXIT_CODES.execution;
  }
}

function toPackageName(projectName: string): string {
  const name = projectName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 214)
    .replace(/[._-]+$/g, "");
  return name || "my-blog";
}
