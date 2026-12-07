#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { Command, CommanderError } from "commander";
import { getTemplate, listTemplates } from "./template-registry.js";
import { inspectLaunchTarget, markPartialPhase, readPartialState, removePartialState, validateBuildOutputs, writeRecipeFiles, } from "./launch-engine.js";
const EXIT_CODES = {
    success: 0,
    usage: 2,
    prerequisite: 3,
    conflict: 4,
    execution: 5,
    validation: 6,
    cancelled: 7,
};
let cancellationRequested = false;
let activeChild;
process.on("SIGINT", () => {
    cancellationRequested = true;
    activeChild?.kill("SIGINT");
});
const program = new Command();
program
    .name("whyi")
    .description("Create a simple project from a built-in template")
    .version("0.3.0")
    .showHelpAfterError("(add -h for additional information)")
    .exitOverride();
program
    .command("start")
    .description("Create and validate a new project")
    .argument("<template>", "Built-in template name")
    .argument("<directory>", "Directory for the new project")
    .addHelpText("after", `\nBuilt-in templates:\n${listTemplates()
    .map((template) => `  ${template.name}  ${template.description}`)
    .join("\n")}`)
    .action(async (templateName, directory) => {
    await launchTemplate(templateName, directory);
});
program
    .command("templates")
    .description("List built-in project templates")
    .action(() => {
    for (const template of listTemplates()) {
        console.log(`${template.name}  ${template.description}`);
    }
});
try {
    await program.parseAsync();
}
catch (error) {
    if (error instanceof CommanderError) {
        process.exitCode =
            error.code === "commander.helpDisplayed" || error.code === "commander.version"
                ? EXIT_CODES.success
                : EXIT_CODES.usage;
    }
    else {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Error: Unexpected launch failure: ${message}`);
        process.exitCode = EXIT_CODES.execution;
    }
}
async function launchTemplate(templateName, directory) {
    const template = getTemplate(templateName);
    if (!template) {
        console.error(`Error: Unknown template "${templateName}".`);
        console.error("Available templates:");
        for (const available of listTemplates()) {
            console.error(`  ${available.name}`);
        }
        process.exitCode = EXIT_CODES.usage;
        return;
    }
    const targetDirectory = path.resolve(directory);
    let targetState;
    try {
        targetState = await inspectLaunchTarget(targetDirectory);
    }
    catch (error) {
        if (!isFileSystemError(error)) {
            throw error;
        }
        if (error.code === "ENOENT") {
            targetState = { exists: false, partial: false };
        }
        else if (error.code === "ENOTDIR") {
            console.error(`Error: Target is not a directory: ${targetDirectory}`);
            process.exitCode = EXIT_CODES.conflict;
            return;
        }
        else if (error.code === "ENOTEMPTY") {
            console.error(`Error: Directory is not empty: ${targetDirectory}`);
            process.exitCode = EXIT_CODES.conflict;
            return;
        }
        else {
            reportFileSystemError(error, targetDirectory);
            return;
        }
    }
    if (targetState.partial) {
        let phase = "unknown";
        try {
            phase = (await readPartialState(targetDirectory)).phase;
        }
        catch {
            phase = "unknown";
        }
        console.error(`Error: Partial project state was detected (${phase}). Remove .whyi-partial.json and generated files intentionally, or start in a new empty directory.`);
        process.exitCode = EXIT_CODES.conflict;
        return;
    }
    if (!checkPrerequisites(template.nodeMinimum, template.npmMinimum, template.description)) {
        return;
    }
    if (cancellationRequested) {
        reportCancellation("Project setup", targetDirectory);
        return;
    }
    const fallbackName = `my-${templateName}`;
    const projectName = path.basename(targetDirectory) || fallbackName;
    const packageName = toPackageName(projectName, fallbackName);
    const recipeFiles = template.createFiles(projectName, packageName);
    console.log(`Plan: ${template.description} at ${targetDirectory}`);
    if (!targetState.exists) {
        console.log("- Create the target directory");
    }
    console.log(`- Write ${recipeFiles.length} project files`);
    console.log("- Install dependencies with npm");
    console.log(`- Run the ${template.buildDescription}`);
    try {
        await writeRecipeFiles(targetDirectory, targetState, recipeFiles, template.name, () => cancellationRequested, (operation) => reportCancellation(operation, targetDirectory));
    }
    catch (error) {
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
    await markPartialPhase(targetDirectory, template.name, "dependency-install");
    const installResult = await runNpm(["install", "--no-audit", "--no-fund"], targetDirectory);
    if (!reportCommandFailure("Dependency installation", installResult, targetDirectory)) {
        return;
    }
    await markPartialPhase(targetDirectory, template.name, "build");
    const buildResult = await runNpm(["run", "build"], targetDirectory);
    if (!reportCommandFailure(template.buildDescription, buildResult, targetDirectory)) {
        return;
    }
    await markPartialPhase(targetDirectory, template.name, "validation");
    let validation;
    try {
        validation = await validateBuildOutputs(targetDirectory, template.buildOutputs, () => cancellationRequested, (operation) => reportCancellation(operation, targetDirectory));
    }
    catch (error) {
        if (!isFileSystemError(error)) {
            throw error;
        }
        reportFileSystemError(error, targetDirectory);
        return;
    }
    if (!validation.valid) {
        if (validation.missing) {
            console.error(`Error: Project validation failed; expected ${validation.missing} was not generated.`);
            process.exitCode = EXIT_CODES.validation;
        }
        return;
    }
    await removePartialState(targetDirectory);
    console.log(`Created and validated ${targetDirectory}`);
    console.log("Next steps:");
    console.log(`  cd ${JSON.stringify(path.relative(process.cwd(), targetDirectory) || ".")}`);
    for (const nextStep of template.nextSteps) {
        console.log(`  ${nextStep}`);
    }
}
function checkPrerequisites(nodeMinimum, npmMinimum, templateDescription) {
    if (!isVersionAtLeast(process.versions.node, nodeMinimum)) {
        console.error(`Error: ${templateDescription} requires Node.js ${nodeMinimum.replace(/\.0$/, "")} or newer; found ${process.versions.node}.`);
        process.exitCode = EXIT_CODES.prerequisite;
        return false;
    }
    const npmCheck = spawnSync(npmCommand(), ["--version"], {
        encoding: "utf8",
        shell: process.platform === "win32",
        windowsHide: true,
    });
    if (npmCheck.error ||
        npmCheck.status !== 0 ||
        !isVersionAtLeast(npmCheck.stdout, npmMinimum)) {
        console.error(`Error: ${templateDescription} requires npm ${npmMinimum} or newer. Install or update npm and try again.`);
        process.exitCode = EXIT_CODES.prerequisite;
        return false;
    }
    return true;
}
function runNpm(args, cwd) {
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
function npmCommand() {
    return process.platform === "win32" ? "npm.cmd" : "npm";
}
function isVersionAtLeast(actualVersion, minimumVersion) {
    const actualMatch = actualVersion.trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
    const minimumMatch = minimumVersion.match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!actualMatch || !minimumMatch) {
        return false;
    }
    const actual = actualMatch.slice(1).map(Number);
    const minimum = minimumMatch.slice(1).map(Number);
    for (let index = 0; index < minimum.length; index += 1) {
        if (actual[index] > minimum[index])
            return true;
        if (actual[index] < minimum[index])
            return false;
    }
    return true;
}
function reportCommandFailure(operation, result, targetDirectory) {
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
    }
    else {
        console.error(`Error: ${operation} failed${result.signal ? ` (${result.signal})` : ` with exit code ${result.code}`}. Project files remain at ${targetDirectory}.`);
        process.exitCode = EXIT_CODES.execution;
    }
    return false;
}
function reportCancellation(operation, targetDirectory) {
    console.error(`Cancelled: ${operation}. Any files already created remain at ${targetDirectory}.`);
    process.exitCode = EXIT_CODES.cancelled;
}
function isFileSystemError(error) {
    return error instanceof Error && "code" in error && typeof error.code === "string";
}
function reportFileSystemError(error, targetDirectory) {
    if (error.code === "ENOTDIR") {
        console.error(`Error: Target is not a directory: ${targetDirectory}`);
        process.exitCode = EXIT_CODES.conflict;
    }
    else if (error.code === "EEXIST") {
        console.error(`Error: A file appeared at the target while creating the project: ${targetDirectory}`);
        process.exitCode = EXIT_CODES.conflict;
    }
    else if (error.code === "EACCES" || error.code === "EPERM") {
        console.error(`Error: Permission denied while creating a project at ${targetDirectory}.`);
        process.exitCode = EXIT_CODES.execution;
    }
    else {
        console.error(`Error: Unable to create a project at ${targetDirectory}: ${error.message}`);
        process.exitCode = EXIT_CODES.execution;
    }
}
function toPackageName(projectName, fallback) {
    const name = projectName
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^[._-]+|[._-]+$/g, "")
        .slice(0, 214)
        .replace(/[._-]+$/g, "");
    return name || fallback;
}
