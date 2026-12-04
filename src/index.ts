#!/usr/bin/env node

import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";

const program = new Command();

program
  .name("whyi")
  .description("An opinionated project launcher")
  .version("0.1.0");

program
  .command("start")
  .description("Start a new project")
  .command("blog")
  .description("Create a minimal blog project")
  .argument("<directory>", "Directory for the new blog")
  .action(async (directory: string) => {
    const targetDirectory = path.resolve(directory);

    try {
      const existingEntries = await readdir(targetDirectory);
      if (existingEntries.length > 0) {
        console.error(`Error: Directory is not empty: ${targetDirectory}`);
        process.exitCode = 1;
        return;
      }
    } catch (error) {
      if (!isFileSystemError(error) || error.code !== "ENOENT") {
        if (isFileSystemError(error) && error.code === "ENOTDIR") {
          console.error(`Error: Target is not a directory: ${targetDirectory}`);
          process.exitCode = 1;
          return;
        }
        throw error;
      }

      await mkdir(targetDirectory, { recursive: true });
    }

    const projectName = path.basename(targetDirectory);
    await writeFile(
      path.join(targetDirectory, "README.md"),
      `# ${projectName}\n\nA blog project created by whyi.\n`,
      "utf8",
    );

    console.log(`Created ${targetDirectory}`);
  });

await program.parseAsync();

function isFileSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error;
}
