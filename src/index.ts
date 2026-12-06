#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { Command, CommanderError } from "commander";
import { getTemplate, listTemplates, registerTemplate } from "./template-registry.js";
import { ConfigError, loadEffectiveConfig, type TeamPolicy } from "./config.js";
import { loadLocalRecipes, LocalRecipeError } from "./local-recipe.js";
import {
  RemoteSourceError,
  verifyRemoteProvenance,
  verifyRemoteSource,
} from "./remote-source.js";
import {
  addSourceRegistryEntry,
  readSourceRegistry,
  refreshSourceRegistry,
  removeSourceRegistryEntry,
  SourceRegistryError,
} from "./source-registry.js";
import {
  PARTIAL_STATE_FILE,
  inspectLaunchTarget,
  markPartialPhase,
  readPartialState,
  removePartialState,
  validateBuildOutputs,
  writeRecipeFiles,
} from "./launch-engine.js";

const EXIT_CODES = {
  success: 0,
  usage: 2,
  prerequisite: 3,
  conflict: 4,
  execution: 5,
  validation: 6,
  cancelled: 7,
} as const;

let localRecipeLoadError: LocalRecipeError | undefined;
let localRecipes: Awaited<ReturnType<typeof loadLocalRecipes>> = [];
try {
  localRecipes = await loadLocalRecipes(process.cwd());
  for (const recipe of localRecipes) {
    if (getTemplate(recipe.name)) {
      throw new LocalRecipeError(
        `Local recipe name "${recipe.name}" conflicts with a built-in recipe.`,
        path.join(process.cwd(), ".whyi", "recipes.json"),
      );
    }
    registerTemplate(recipe);
  }
} catch (error) {
  if (error instanceof LocalRecipeError) {
    localRecipeLoadError = error;
  } else {
    throw error;
  }
}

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
  .version("0.2.0")
  .showHelpAfterError("(add -h for additional information)")
  .exitOverride();

async function diagnoseEnvironment(): Promise<void> {
  let failed = false;

  try {
    const partial = await readPartialState(process.cwd());
    console.log(`WARN partial launch ${partial.template} (${partial.phase})`);
    console.log("Recovery: inspect the project files, fix the failed phase, or start in a new empty directory.");
  } catch (error) {
    if (isFileSystemError(error) && error.code === "ENOENT") {
      console.log("PASS partial launch state none");
    } else if (error instanceof SyntaxError) {
      console.log("WARN partial launch unknown (invalid .whyi-partial.json)");
      console.log("Recovery: inspect or remove invalid .whyi-partial.json before retrying.");
    } else {
      console.log("PASS partial launch state none");
    }
  }

  if (isVersionAtLeast(process.versions.node, "22.19.0")) {
    console.log(`PASS Node.js ${process.versions.node}`);
  } else {
    console.log(`FAIL Node.js 22.19.0 or newer (found ${process.versions.node})`);
    failed = true;
  }

  const npmCheck = spawnSync(npmCommand(), ["--version"], {
    encoding: "utf8",
    shell: process.platform === "win32",
    windowsHide: true,
  });
  if (
    !npmCheck.error &&
    npmCheck.status === 0 &&
    isVersionAtLeast(npmCheck.stdout, "9.6.5")
  ) {
    console.log(`PASS npm ${npmCheck.stdout.trim()}`);
  } else {
    console.log("FAIL npm 9.6.5 or newer");
    failed = true;
  }

  const templates = listTemplates();
  if (templates.length >= 6) {
    console.log(`PASS templates ${templates.map((template) => template.name).join(", ")}`);
  } else {
    console.log("FAIL built-in template registry");
    failed = true;
  }

  try {
    await lstat(path.join(process.cwd(), "dist", "index.js"));
    console.log("PASS CLI build dist/index.js");
  } catch {
    console.log("FAIL CLI build dist/index.js");
    failed = true;
  }

  try {
    const effective = await loadEffectiveConfig();
    console.log("PASS configuration");
    if (effective.teamPolicy) {
      const template = effective.config.defaultTemplate ?? "blog";
      const targetDirectory = effective.config.targetDirectory;
      let violated = false;
      if (
        effective.teamPolicy.approvedTemplates &&
        !effective.teamPolicy.approvedTemplates.includes(template)
      ) {
        violated = true;
      }
      if (effective.teamPolicy.targetDirectoryRoot && targetDirectory) {
        const relative = path.relative(
          effective.teamPolicy.targetDirectoryRoot,
          targetDirectory,
        );
        if (
          relative === ".." ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative)
        ) {
          violated = true;
        }
      }
      if (!(await validateSourceRegistryLock(effective.teamPolicy))) {
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      if (!(await validateSourceBundle(effective.teamPolicy))) {
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      if (effective.teamPolicy?.sourceBundleFile) {
        console.log(
          `PASS source bundle ${effective.teamPolicy.sourceBundleFile}`,
        );
      }
      if (violated) {
        console.log("FAIL team policy effective configuration violates team policy");
        failed = true;
      } else {
        console.log("PASS team policy");
      }
    } else {
      console.log("PASS team policy none");
    }
  } catch (error) {
    if (error instanceof ConfigError) {
      console.log(`FAIL configuration ${error.message}`);
    } else {
      console.log("FAIL configuration could not be read");
    }
    failed = true;
  }

  try {
    const effective = await loadEffectiveConfig();
    const registry = await readSourceRegistry();
    if (
      effective.teamPolicy?.requireSignedRemoteSources &&
      registry.sources.some((source) => !source.signed)
    ) {
      console.log("FAIL remote sources unsigned entries violate team policy");
      failed = true;
    } else {
      console.log(
        `PASS remote source registry ${registry.sources.length} entries`,
      );
    }
  } catch (error) {
    console.log(
      `FAIL remote source registry ${error instanceof Error ? error.message : String(error)}`,
    );
    failed = true;
  }

  process.exitCode = failed ? EXIT_CODES.prerequisite : EXIT_CODES.success;
}

async function diagnoseEnvironmentJson(): Promise<void> {
  let failed = false;
  let partial: { template: string; phase: string } | null = null;
  let partialInvalid = false;
  try {
    partial = await readPartialState(process.cwd());
  } catch (error) {
    if (error instanceof SyntaxError) {
      partialInvalid = true;
    }
  }

  const nodeValid = isVersionAtLeast(process.versions.node, "22.19.0");
  if (!nodeValid) {
    failed = true;
  }
  const npmCheck = spawnSync(npmCommand(), ["--version"], {
    encoding: "utf8",
    shell: process.platform === "win32",
    windowsHide: true,
  });
  const npmVersion =
    !npmCheck.error && npmCheck.status === 0
      ? npmCheck.stdout.trim()
      : null;
  const npmValid =
    npmVersion !== null && isVersionAtLeast(npmVersion, "9.6.5");
  if (!npmValid) {
    failed = true;
  }

  const templates = listTemplates();
  const templateValid = templates.length >= 6;
  if (!templateValid) {
    failed = true;
  }

  let cliBuildValid = true;
  try {
    await lstat(path.join(process.cwd(), "dist", "index.js"));
  } catch {
    cliBuildValid = false;
    failed = true;
  }

  let configurationValid = true;
  let effectiveConfig: Awaited<ReturnType<typeof loadEffectiveConfig>> | null = null;
  let configurationError: string | null = null;
  let teamPolicyValid = true;
  let teamPolicyViolations: string[] = [];
  let teamPolicy: TeamPolicy | null = null;
  try {
    effectiveConfig = await loadEffectiveConfig();
    teamPolicy = effectiveConfig.teamPolicy;
    if (effectiveConfig.teamPolicy) {
      const template = effectiveConfig.config.defaultTemplate ?? "blog";
      const targetDirectory = effectiveConfig.config.targetDirectory;
      if (
        effectiveConfig.teamPolicy.approvedTemplates &&
        !effectiveConfig.teamPolicy.approvedTemplates.includes(template)
      ) {
        teamPolicyViolations.push(`template:${template}`);
      }
      if (effectiveConfig.teamPolicy.targetDirectoryRoot && targetDirectory) {
        const relative = path.relative(
          effectiveConfig.teamPolicy.targetDirectoryRoot,
          targetDirectory,
        );
        if (
          relative === ".." ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative)
        ) {
          teamPolicyViolations.push(`target:${targetDirectory}`);
        }
      }
      if (
        !(await validateSourceRegistryLock(effectiveConfig.teamPolicy)) ||
        !(await validateSourceBundle(effectiveConfig.teamPolicy))
      ) {
        teamPolicyViolations.push("source-policy");
      }
      teamPolicyValid = teamPolicyViolations.length === 0;
    }
  } catch (error) {
    configurationValid = false;
    teamPolicyValid = false;
    configurationError =
      error instanceof Error ? error.message : "Configuration could not be read";
    failed = true;
  }

  let remoteRegistryValid = true;
  let remoteRegistryCount = 0;
  let remoteRegistryError: string | null = null;
  try {
    const registry = await readSourceRegistry();
    remoteRegistryCount = registry.sources.length;
    if (
      effectiveConfig?.teamPolicy?.requireSignedRemoteSources &&
      registry.sources.some((source) => !source.signed)
    ) {
      remoteRegistryValid = false;
      failed = true;
    }
  } catch (error) {
    remoteRegistryValid = false;
    remoteRegistryError =
      error instanceof Error ? error.message : "Remote source registry could not be read";
    failed = true;
  }

  if (!configurationValid || !teamPolicyValid) {
    failed = true;
  }

  console.log(JSON.stringify({
    ok: !failed,
    node: {
      version: process.versions.node,
      valid: nodeValid,
      minimum: "22.19.0",
    },
    npm: {
      version: npmVersion,
      valid: npmValid,
      minimum: "9.6.5",
    },
    templates: {
      valid: templateValid,
      names: templates.map((template) => template.name),
    },
    cliBuild: {
      valid: cliBuildValid,
      path: "dist/index.js",
    },
    partialLaunch: partialInvalid
      ? { valid: false, invalid: true, template: null, phase: null }
      : partial
        ? { valid: false, invalid: false, template: partial.template, phase: partial.phase }
        : { valid: true, invalid: false, template: null, phase: null },
    configuration: {
      valid: configurationValid,
      error: configurationError,
      defaultTemplate:
        effectiveConfig?.config.defaultTemplate ?? "blog",
      targetDirectory:
        effectiveConfig?.config.targetDirectory ?? null,
    },
    teamPolicy: {
      configured: teamPolicy !== null,
      valid: teamPolicyValid,
      violations: teamPolicyViolations,
      policy: teamPolicy,
    },
    remoteRegistry: {
      valid: remoteRegistryValid,
      count: remoteRegistryCount,
      error: remoteRegistryError,
    },
  }, null, 2));

  process.exitCode = failed ? EXIT_CODES.prerequisite : EXIT_CODES.success;
}

const startCommand = program
  .command("start")
  .description("Create a new project from a built-in recipe")
  .action(async () => {
    const effective = await loadEffectiveConfig();
    const templateName = effective.config.defaultTemplate ?? "blog";
    if (!getTemplate(templateName)) {
      console.error(
        `Error: Configured default template "${templateName}" is not registered.`,
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    if (!effective.config.targetDirectory) {
      console.error(
        'Error: A target directory is required. Pass <directory> or set "targetDirectory" in .whyi.json.',
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    await launchTemplate(templateName, undefined, effective, "config");
  });

startCommand.addHelpText(
  "after",
  `\nBuilt-in project types:\n${listTemplates()
    .map((template) => `  ${template.name}  ${template.description}`)
    .join("\n")}`,
);

program
  .command("check-target")
  .description("Inspect a project target without changing files")
  .argument("[directory]", "Target directory")
  .option("--json", "Output target state as JSON")
  .action(async (
    directory: string | undefined,
    options: { json?: boolean },
  ) => {
    const effective = await loadEffectiveConfig();
    const targetDirectory = directory
      ? path.resolve(directory)
      : effective.config.targetDirectory;
    if (!targetDirectory) {
      if (options.json) {
        console.log(JSON.stringify({
          targetDirectory: null,
          state: "missing",
          usable: false,
          reason: "No target directory was provided or configured.",
        }, null, 2));
      } else {
        console.error(
          "Error: A target directory is required. Pass [directory] or set targetDirectory in configuration.",
        );
      }
      process.exitCode = EXIT_CODES.usage;
      return;
    }

    let state: "missing" | "empty" | "conflict" | "partial";
    let reason: string | null = null;
    try {
      const inspected = await inspectLaunchTarget(targetDirectory);
      state = inspected.partial ? "partial" : "empty";
      if (inspected.partial) {
        reason = "A .whyi-partial.json launch state is present.";
      }
    } catch (error) {
      if (isFileSystemError(error) && error.code === "ENOENT") {
        state = "missing";
      } else if (isFileSystemError(error) && error.code === "ENOTDIR") {
        state = "conflict";
        reason = "Target exists but is not a directory.";
      } else if (isFileSystemError(error) && error.code === "ENOTEMPTY") {
        state = "conflict";
        reason = "Directory is not empty.";
      } else {
        state = "conflict";
        reason = error instanceof Error ? error.message : "Target could not be inspected.";
      }
    }
    const usable = state === "missing" || state === "empty";
    if (options.json) {
      console.log(JSON.stringify({
        targetDirectory,
        state,
        usable,
        reason,
      }, null, 2));
    } else {
      console.log(`Target directory: ${targetDirectory}`);
      console.log(`Target state: ${state}`);
      console.log(`Usable: ${usable ? "yes" : "no"}`);
      if (reason) {
        console.log(`Reason: ${reason}`);
      }
    }
    process.exitCode =
      state === "missing" || state === "empty"
        ? EXIT_CODES.success
        : EXIT_CODES.conflict;
  });

program
  .command("templates")
  .description("List built-in project templates")
  .option("--json", "Output template metadata as JSON")
  .option("--check", "Check prerequisites for every built-in template")
  .action((options: { json?: boolean; check?: boolean }) => {
    if (options.check) {
      const nodeVersion = process.versions.node;
      const npmCheck = spawnSync(npmCommand(), ["--version"], {
        encoding: "utf8",
        shell: process.platform === "win32",
        windowsHide: true,
      });
      const npmVersion =
        !npmCheck.error && npmCheck.status === 0
          ? npmCheck.stdout.trim()
          : null;
      const templates = listTemplates().map((template) => {
        const nodeValid = isVersionAtLeast(nodeVersion, template.nodeMinimum);
        const npmValid =
          npmVersion !== null &&
          isVersionAtLeast(npmVersion, template.npmMinimum);
        return {
          name: template.name,
          ready: nodeValid && npmValid,
          node: {
            version: nodeVersion,
            minimum: template.nodeMinimum,
            valid: nodeValid,
          },
          npm: {
            version: npmVersion,
            minimum: template.npmMinimum,
            valid: npmValid,
          },
        };
      });
      const ready = templates.every((template) => template.ready);
      if (options.json) {
        console.log(JSON.stringify({
          ready,
          node: nodeVersion,
          npm: npmVersion,
          templates,
        }, null, 2));
      } else {
        console.log(`Node.js: ${nodeVersion}`);
        console.log(`npm: ${npmVersion ?? "unavailable"}`);
        for (const template of templates) {
          console.log(`${template.ready ? "READY" : "NOT READY"} ${template.name}`);
        }
        console.log(`Ready: ${ready ? "yes" : "no"}`);
      }
      process.exitCode = ready
        ? EXIT_CODES.success
        : EXIT_CODES.prerequisite;
      return;
    }
    if (options.json) {
      console.log(JSON.stringify(
        listTemplates().map((template) => ({
          name: template.name,
          description: template.description,
          directory: template.directory,
          buildOutputs: template.buildOutputs,
          nextSteps: template.nextSteps,
        })),
        null,
        2,
      ));
      return;
    }
    for (const template of listTemplates()) {
      console.log(`${template.name}  ${template.description}`);
    }
  });

program
  .command("template")
  .description("Inspect one built-in project template")
  .argument("<name>", "Template name")
  .option("--json", "Output template details as JSON")
  .option("--check", "Check template prerequisites without changing files")
  .action((name: string, options: { json?: boolean; check?: boolean }) => {
    const template = getTemplate(name);
    if (!template) {
      console.error(
        `Error: Unknown template "${name}". Run "whyi templates" to list built-in templates.`,
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    const details = {
      name: template.name,
      description: template.description,
      directory: template.directory,
      nodeMinimum: template.nodeMinimum,
      npmMinimum: template.npmMinimum,
      buildDescription: template.buildDescription,
      buildOutputs: template.buildOutputs,
      nextSteps: template.nextSteps,
      maintenance: template.maintenance,
    };
    if (options.check) {
      const nodeVersion = process.versions.node;
      const nodeValid = isVersionAtLeast(nodeVersion, template.nodeMinimum);
      const npmCheck = spawnSync(npmCommand(), ["--version"], {
        encoding: "utf8",
        shell: process.platform === "win32",
        windowsHide: true,
      });
      const npmVersion =
        !npmCheck.error && npmCheck.status === 0
          ? npmCheck.stdout.trim()
          : null;
      const npmValid =
        npmVersion !== null &&
        isVersionAtLeast(npmVersion, template.npmMinimum);
      const readiness = {
        name: template.name,
        ready: nodeValid && npmValid,
        node: {
          version: nodeVersion,
          minimum: template.nodeMinimum,
          valid: nodeValid,
        },
        npm: {
          version: npmVersion,
          minimum: template.npmMinimum,
          valid: npmValid,
        },
      };
      if (options.json) {
        console.log(JSON.stringify(readiness, null, 2));
      } else {
        console.log(`Template: ${template.name}`);
        console.log(
          `Node.js: ${nodeValid ? "ready" : "missing"} (${nodeVersion}, minimum ${template.nodeMinimum})`,
        );
        console.log(
          `npm: ${npmValid ? "ready" : "missing"} (${npmVersion ?? "unavailable"}, minimum ${template.npmMinimum})`,
        );
        console.log(`Ready: ${readiness.ready ? "yes" : "no"}`);
      }
      process.exitCode = readiness.ready
        ? EXIT_CODES.success
        : EXIT_CODES.prerequisite;
      return;
    }
    if (options.json) {
      console.log(JSON.stringify(details, null, 2));
      return;
    }
    console.log(`Name: ${template.name}`);
    console.log(`Description: ${template.description}`);
    console.log(`Directory: ${template.directory}`);
    console.log(`Node.js minimum: ${template.nodeMinimum}`);
    console.log(`npm minimum: ${template.npmMinimum}`);
    console.log(`Build: ${template.buildDescription}`);
    console.log(`Build outputs: ${template.buildOutputs.join(", ")}`);
    console.log(`Next steps: ${template.nextSteps.join(", ")}`);
  });

program
  .command("init")
  .description("Create a project from a built-in template")
  .argument("[template]", "Built-in template name")
  .argument("[directory]", "Directory for the new project")
  .option("--dry-run", "Show the launch plan without creating files")
  .option("--name <name>", "Explicit project name")
  .option("--json", "Output a dry-run plan as JSON")
  .option("--interactive", "Prompt for template and target before launch")
  .action(async (
    templateName: string | undefined,
    directory: string | undefined,
    options: { dryRun?: boolean; name?: string; json?: boolean; interactive?: boolean },
  ) => {
    if (options.interactive && options.json) {
      console.error("Error: --interactive cannot be combined with --json.");
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    const effective = await loadEffectiveConfig();
    if (!templateName && !directory && !options.interactive) {
      templateName = effective.config.defaultTemplate ?? "blog";
      directory = effective.config.targetDirectory;
      if (!directory) {
        console.log(
          `Default template: ${templateName}`,
        );
        console.log(
          "No target directory is configured. Pass <directory>, use --interactive, or set targetDirectory.",
        );
        process.exitCode = EXIT_CODES.usage;
        return;
      }
      if (!options.dryRun && !options.json) {
        console.log(
          `Default init plan: ${templateName} -> ${directory}`,
        );
        console.log(
          "Re-run with --dry-run to inspect, or --interactive to confirm before launch.",
        );
        process.exitCode = EXIT_CODES.usage;
        return;
      }
    }
    let interactiveReadline:
      | ReturnType<typeof createInterface>
      | undefined;
    let pipedAnswers: string[] | undefined;
    if (options.interactive) {
      if (process.stdin.isTTY) {
        interactiveReadline = createInterface({
          input: process.stdin,
          output: process.stdout,
        });
      } else {
        pipedAnswers = readFileSync(process.stdin.fd, "utf8")
          .split(/\r?\n/)
          .filter((answer) => answer.length > 0);
      }
      if (!templateName) {
        console.log(
          `Available templates: ${listTemplates().map((template) => template.name).join(", ")}`,
        );
        templateName = await promptInteractive(
          interactiveReadline,
          pipedAnswers,
          "Template",
          effective.config.defaultTemplate ?? "blog",
        );
      }
      if (!directory) {
        directory = await promptInteractive(
          interactiveReadline,
          pipedAnswers,
          "Target directory",
          effective.config.targetDirectory ?? path.join(process.cwd(), "project"),
        );
      }
    }
    if (!templateName) {
      interactiveReadline?.close();
      console.error(
        'Error: A template is required. Pass <template> or use --interactive.',
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    const template = getTemplate(templateName);
    if (!template) {
      interactiveReadline?.close();
      console.error(
        `Error: Unknown template "${templateName}". Run "whyi templates" to list built-in templates.`,
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    if (!directory) {
      directory = effective.config.targetDirectory;
    }
    if (!directory) {
      interactiveReadline?.close();
      console.error(
        "Error: A target directory is required. Pass <directory> or set targetDirectory in configuration.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    if (options.interactive && !options.dryRun) {
      await launchTemplate(
        templateName,
        directory,
        effective,
        "command",
        true,
        options.name,
        false,
      );
      const answer = await promptInteractive(
        interactiveReadline,
        pipedAnswers,
        "Proceed with launch? (yes/no)",
        "no",
      );
      if (!/^y(?:es)?$/i.test(answer.trim())) {
        interactiveReadline?.close();
        process.exitCode = EXIT_CODES.cancelled;
        console.log("Launch cancelled.");
        return;
      }
    }
    interactiveReadline?.close();
    await launchTemplate(
      templateName,
      directory,
      undefined,
      "command",
      options.dryRun,
      options.name,
      options.json,
    );
  });

const sourceCommand = program
  .command("source")
  .description("Verify and inspect remote recipe sources");

sourceCommand
  .command("verify")
  .description("Verify an HTTPS remote source by SHA-256 without executing it")
  .argument("<url>", "HTTPS URL for the remote source")
  .requiredOption("--sha256 <digest>", "Expected 64-character SHA-256 digest")
  .action(async (sourceUrl: string, options: { sha256: string }) => {
    try {
      const result = await verifyRemoteSource(sourceUrl, options.sha256);
      console.log(`Verified remote source: ${result.url}`);
      console.log(`SHA-256: ${result.sha256}`);
      console.log(`Bytes: ${result.bytes}`);
    } catch (error) {
      if (error instanceof RemoteSourceError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceCommand
  .command("provenance")
  .description("Verify a signed or verifiable remote source manifest")
  .argument("<manifest>", "Path to a local JSON provenance manifest")
  .action(async (manifestPath: string) => {
    try {
      const absolutePath = path.resolve(manifestPath);
      const result = await verifyRemoteProvenance(absolutePath);
      console.log(`Verified publisher: ${result.publisher}`);
      console.log(`Verified source: ${result.url}`);
      console.log(`SHA-256: ${result.sha256}`);
      console.log(`Signed: ${result.signed ? "yes" : "no"}`);
    } catch (error) {
      if (error instanceof RemoteSourceError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceCommand
  .command("install")
  .description("Install a verified remote recipe manifest without executing it")
  .argument("<manifest>", "Path to a local provenance manifest")
  .option("--yes", "Explicitly confirm installation")
  .action(async (manifestPath: string, options: { yes?: boolean }) => {
    if (!options.yes) {
      console.error(
        "Error: Refusing to install a remote recipe without --yes.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }

    try {
      const result = await verifyRemoteProvenance(path.resolve(manifestPath));
      let manifest: unknown;
      try {
        manifest = JSON.parse(result.bodyText);
      } catch (error) {
        throw new RemoteSourceError(
          `Verified source is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (
        !manifest ||
        typeof manifest !== "object" ||
        Array.isArray(manifest) ||
        (manifest as Record<string, unknown>).version !== 1
      ) {
        throw new RemoteSourceError(
          "Verified source is not a supported local recipe manifest.",
        );
      }

      const targetDirectory = path.join(process.cwd(), ".whyi");
      const targetPath = path.join(targetDirectory, "recipes.json");
      await mkdir(targetDirectory, { recursive: true });
      await writeFile(
        targetPath,
        `${JSON.stringify(manifest, null, 2)}\n`,
        { encoding: "utf8", flag: "wx" },
      );
      console.log(`Installed verified remote recipe manifest: ${targetPath}`);
      console.log(`Publisher: ${result.publisher}`);
      console.log(`SHA-256: ${result.sha256}`);
      console.log(`Signed: ${result.signed ? "yes" : "no"}`);
    } catch (error) {
      if (error instanceof RemoteSourceError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (isFileSystemError(error) && error.code === "EEXIST") {
        console.error(
          "Error: Local recipe manifest already exists. Remove or migrate it explicitly.",
        );
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      throw error;
    }
  });

const sourceRegistryCommand = sourceCommand
  .command("registry")
  .description("Manage opt-in remote source registry entries");

sourceRegistryCommand
  .command("list")
  .description("List verified remote source registry entries")
  .action(async () => {
    try {
      const registry = await readSourceRegistry();
      if (registry.sources.length === 0) {
        console.log("No verified remote sources registered.");
        return;
      }
      for (const source of registry.sources) {
        console.log(
          `${source.name}  ${source.publisher}  ${source.sourceUrl}  signed=${source.signed ? "yes" : "no"}`,
        );
      }
    } catch (error) {
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("add")
  .description("Verify and register a remote provenance source")
  .argument("<name>", "Stable local source name")
  .argument("<manifest>", "Path to a local provenance manifest")
  .option("--recipe <name>", "Optional registered recipe name")
  .action(async (name: string, manifestPath: string, options: { recipe?: string }) => {
    try {
      const result = await verifyRemoteProvenance(path.resolve(manifestPath));
      const effective = await loadEffectiveConfig();
      if (
        effective.teamPolicy?.requireSignedRemoteSources &&
        !result.signed
      ) {
        throw new SourceRegistryError(
          "Team policy requires signed remote provenance.",
        );
      }
      await addSourceRegistryEntry({
        name,
        recipeName: options.recipe,
        sourceUrl: result.url,
        sha256: result.sha256,
        publisher: result.publisher,
        signed: result.signed,
        manifestPath: path.relative(process.cwd(), path.resolve(manifestPath)),
      });
      console.log(`Registered remote source: ${name}`);
    } catch (error) {
      if (
        error instanceof RemoteSourceError ||
        error instanceof SourceRegistryError
      ) {
        console.error(`Error: ${error.message}`);
        process.exitCode =
          error instanceof SourceRegistryError
            ? EXIT_CODES.conflict
            : EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("refresh")
  .description("Preview provenance drift for registered remote sources")
  .option("--dry-run", "Report drift without updating registry")
  .action(async (options: { dryRun?: boolean }) => {
    if (!options.dryRun) {
      console.error(
        "Error: Source refresh is read-only. Re-run with --dry-run.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    try {
      const results = await refreshSourceRegistry();
      if (results.length === 0) {
        console.log("No verified remote sources registered.");
        return;
      }
      for (const result of results) {
        if (result.status === "missing-manifest") {
          console.log(`- ${result.name}: manifest unavailable`);
        } else if (result.status === "changed") {
          console.log(
            `- ${result.name}: changed ${result.previousSha256} -> ${result.currentSha256}`,
          );
        } else {
          console.log(`- ${result.name}: unchanged`);
        }
      }
      console.log("Refresh preview: no registry files changed.");
    } catch (error) {
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("audit")
  .description("Audit registered remote source trust and provenance state")
  .option("--json", "Output audit as JSON")
  .action(async (options: { json?: boolean }) => {
    try {
      const jsonOutput = options.json || process.argv.includes("--json");
      const registry = await readSourceRegistry();
      const effective = await loadEffectiveConfig();
      const refresh = await refreshSourceRegistry();
      const refreshByName = new Map(
        refresh.map((result) => [result.name, result]),
      );
      const audit = registry.sources.map((source) => ({
        name: source.name,
        publisher: source.publisher,
        signed: source.signed,
        drift: refreshByName.get(source.name)?.status ?? "missing-manifest",
        sourceUrl: source.sourceUrl,
      }));
      const violations: string[] = [];
      if (effective.teamPolicy?.requireSignedRemoteSources) {
        for (const source of audit) {
          if (!source.signed) {
            violations.push(`unsigned:${source.name}`);
          }
        }
      }

      if (options.json) {
        console.log(JSON.stringify({
          requireSignedRemoteSources:
            effective.teamPolicy?.requireSignedRemoteSources ?? false,
          sources: audit,
          violations,
        }, null, 2));
      } else if (audit.length === 0) {
        console.log("Remote sources: none");
      } else {
        for (const source of audit) {
          console.log(
            `${source.name}  signed=${source.signed ? "yes" : "no"}  drift=${source.drift}`,
          );
        }
      }
      process.exitCode =
        violations.length === 0 ? EXIT_CODES.success : EXIT_CODES.usage;
    } catch (error) {
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("import")
  .description("Import a source registry snapshot")
  .argument("<file>", "JSON registry snapshot")
  .option("--merge", "Merge entries into the existing registry")
  .option("--require-signed", "Reject unsigned source entries")
  .action(async (file: string, options: { merge?: boolean; requireSigned?: boolean }) => {
    try {
      const snapshotPath = path.resolve(file);
      const snapshot = JSON.parse(await readFile(snapshotPath, "utf8")) as unknown;
      if (
        !snapshot ||
        typeof snapshot !== "object" ||
        Array.isArray(snapshot)
      ) {
        throw new SourceRegistryError("Registry snapshot must be a JSON object.");
      }
      const object = snapshot as Record<string, unknown>;
      if (object.version !== 1 || !Array.isArray(object.sources)) {
        throw new SourceRegistryError(
          "Registry snapshot must use version 1 and contain a sources array.",
        );
      }
      const entries = object.sources as unknown[];
      if (entries.length > 100) {
        throw new SourceRegistryError(
          "Registry snapshot cannot contain more than 100 sources.",
        );
      }
      const effective = await loadEffectiveConfig();
      const requireSigned =
        options.requireSigned ||
        effective.teamPolicy?.requireSignedRemoteSources === true;
      const existing = await readSourceRegistry();
      if (!options.merge && existing.sources.length > 0) {
        throw new SourceRegistryError(
          "Source registry already exists. Re-run with --merge.",
        );
      }
      for (const entry of entries) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          throw new SourceRegistryError("Registry snapshot contains an invalid source entry.");
        }
        const value = entry as Record<string, unknown>;
        if (
          typeof value.name !== "string" ||
          typeof value.sourceUrl !== "string" ||
          typeof value.sha256 !== "string" ||
          typeof value.publisher !== "string" ||
          typeof value.signed !== "boolean"
        ) {
          throw new SourceRegistryError(
            "Registry snapshot contains incomplete source metadata.",
          );
        }
        if (requireSigned && value.signed !== true) {
          throw new SourceRegistryError(
            `Registry snapshot source "${String(value.name)}" is not signed.`,
          );
        }
        await addSourceRegistryEntry({
          name: value.name,
          recipeName:
            typeof value.recipeName === "string"
              ? value.recipeName
              : undefined,
          sourceUrl: value.sourceUrl,
          sha256: value.sha256,
          publisher: value.publisher,
          signed: value.signed,
        });
      }
      console.log(`Imported ${entries.length} remote source registry entries.`);
    } catch (error) {
      if (
        error instanceof SourceRegistryError ||
        error instanceof SyntaxError
      ) {
        console.error(
          `Error: ${error instanceof SyntaxError ? "Invalid registry snapshot JSON." : error.message}`,
        );
        process.exitCode =
          error instanceof SourceRegistryError &&
          error.message.includes("Re-run with --merge")
            ? EXIT_CODES.usage
            : EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("export")
  .description("Export registered remote source metadata as JSON")
  .action(async () => {
    try {
      const registry = await readSourceRegistry();
      console.log(JSON.stringify({
        version: registry.version,
        sources: registry.sources.map((source) => ({
          name: source.name,
          recipeName: source.recipeName,
          publisher: source.publisher,
          sourceUrl: source.sourceUrl,
          sha256: source.sha256,
          signed: source.signed,
        })),
      }, null, 2));
    } catch (error) {
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("lock")
  .description("Create or verify a reproducible source registry lock")
  .argument("[file]", "Lock file to verify")
  .option("--write", "Write sources.lock.json")
  .action(async (file: string | undefined, options: { write?: boolean }) => {
    try {
      const registry = await readSourceRegistry();
      const snapshot = JSON.stringify({
        version: registry.version,
        sources: registry.sources.map((source) => ({
          name: source.name,
          publisher: source.publisher,
          sourceUrl: source.sourceUrl,
          sha256: source.sha256,
          signed: source.signed,
        })),
      });
      const sha256 = createHash("sha256").update(snapshot).digest("hex");

      if (options.write) {
        const lockPath = path.join(process.cwd(), "sources.lock.json");
        await writeFile(
          lockPath,
          `${JSON.stringify({ version: 1, sha256, snapshot: JSON.parse(snapshot) }, null, 2)}\n`,
          { encoding: "utf8", flag: "wx" },
        );
        console.log(`Wrote source registry lock: ${lockPath}`);
        console.log(`SHA-256: ${sha256}`);
        return;
      }

      if (!file) {
        console.log(`Current source registry SHA-256: ${sha256}`);
        return;
      }

      const lockPath = path.resolve(file);
      const lock = JSON.parse(await readFile(lockPath, "utf8")) as Record<string, unknown>;
      if (
        lock.version !== 1 ||
        typeof lock.sha256 !== "string" ||
        !lock.snapshot ||
        typeof lock.snapshot !== "object"
      ) {
        throw new SourceRegistryError(
          "Lock file must contain version 1, sha256, and snapshot.",
        );
      }
      const lockedSnapshot = JSON.stringify(lock.snapshot);
      const actualSha256 = createHash("sha256").update(lockedSnapshot).digest("hex");
      if (lock.sha256 !== actualSha256) {
        console.error("Error: Source registry lock checksum is invalid.");
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (lock.sha256 !== sha256) {
        console.error("Error: Source registry differs from the lock snapshot.");
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      console.log(`Source registry lock verified: ${lockPath}`);
    } catch (error) {
      if (
        error instanceof SourceRegistryError ||
        error instanceof SyntaxError
      ) {
        console.error(
          `Error: ${error instanceof SyntaxError ? "Invalid lock JSON." : error.message}`,
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("resolve")
  .description("Resolve a registered remote source to its verified provenance")
  .argument("<name>", "Registered source name")
  .action(async (name: string) => {
    try {
      const registry = await readSourceRegistry();
      const source = registry.sources.find((entry) => entry.name === name);
      if (!source) {
        console.error(`Error: Remote source "${name}" is not registered.`);
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      const effective = await loadEffectiveConfig();
      if (
        effective.teamPolicy?.requireSignedRemoteSources &&
        !source.signed
      ) {
        console.error(
          "Error: Team policy requires signed remote source provenance.",
        );
        process.exitCode = EXIT_CODES.usage;
        return;
      }
      if (!(await validateSourceRegistryLock(effective.teamPolicy))) {
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      console.log(`Resolved source: ${source.name}`);
      console.log(`Recipe: ${source.recipeName ?? "(not specified)"}`);
      console.log(`Publisher: ${source.publisher}`);
      console.log(`URL: ${source.sourceUrl}`);
      console.log(`SHA-256: ${source.sha256}`);
      console.log(`Signed: ${source.signed ? "yes" : "no"}`);
    } catch (error) {
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("launch")
  .description("Plan a registered remote source launch without creating files")
  .argument("<name>", "Registered source name")
  .argument("[directory]", "Target directory")
  .option("--dry-run", "Print the resolved launch plan only")
  .option("--plan-json", "Print the resolved launch plan as JSON")
  .option("--save-plan <file>", "Save the launch plan JSON")
  .action(async (
    name: string,
    directory: string | undefined,
    options: { dryRun?: boolean; planJson?: boolean; savePlan?: string },
  ) => {
    const planJson = options.planJson || process.argv.includes("--plan-json");
    if (!options.dryRun && !planJson && !options.savePlan) {
      console.error(
        "Error: Remote source launch planning requires --dry-run.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    try {
      const registry = await readSourceRegistry();
      const source = registry.sources.find((entry) => entry.name === name);
      if (!source) {
        console.error(`Error: Remote source "${name}" is not registered.`);
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      const effective = await loadEffectiveConfig();
      if (
        effective.teamPolicy?.requireSignedRemoteSources &&
        !source.signed
      ) {
        console.error(
          "Error: Team policy requires signed remote provenance.",
        );
        process.exitCode = EXIT_CODES.usage;
        return;
      }
      if (!(await validateSourceRegistryLock(effective.teamPolicy))) {
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      const targetDirectory = directory
        ? path.resolve(directory)
        : effective.config.targetDirectory ?? null;
      let targetState: "missing" | "empty" | "conflict" | "partial" = "missing";
      if (targetDirectory) {
        try {
          const state = await inspectLaunchTarget(targetDirectory);
          targetState = state.partial ? "partial" : "empty";
        } catch (error) {
          if (isFileSystemError(error) && error.code === "ENOENT") {
            targetState = "missing";
          } else {
            targetState = "conflict";
          }
        }
      }
      const fingerprintPayload = JSON.stringify({
        source: source.name,
        recipeName: source.recipeName ?? null,
        targetDirectory,
        targetState,
        publisher: source.publisher,
        url: source.sourceUrl,
        sha256: source.sha256,
        signed: source.signed,
      });
      const fingerprint = createHash("sha256")
        .update(fingerprintPayload)
        .digest("hex");
      const plan = {
        source: source.name,
        recipeName: source.recipeName ?? null,
        targetDirectory,
        targetState,
        publisher: source.publisher,
        url: source.sourceUrl,
        sha256: source.sha256,
        signed: source.signed,
        fingerprint,
        dryRun: true,
        mutation: false,
      };
      if (options.savePlan) {
        await writeFile(
          path.resolve(options.savePlan),
          `${JSON.stringify(plan, null, 2)}\n`,
          { encoding: "utf8", flag: "wx" },
        );
        console.log(`Saved source launch plan: ${path.resolve(options.savePlan)}`);
      }
      if (planJson) {
        console.log(JSON.stringify(plan, null, 2));
        return;
      }
      console.log(`Remote launch plan: ${source.name}`);
      console.log(`Target state: ${targetState}`);
      console.log(`Target directory: ${targetDirectory ?? "(not configured)"}`);
      console.log(`Publisher: ${source.publisher}`);
      console.log(`URL: ${source.sourceUrl}`);
      console.log(`SHA-256: ${source.sha256}`);
      console.log(`Fingerprint: ${fingerprint}`);
      console.log(`Signed: ${source.signed ? "yes" : "no"}`);
      console.log("Dry run: no files or dependencies were changed.");
    } catch (error) {
      if (isFileSystemError(error) && error.code === "EEXIST") {
        console.error("Error: Saved source launch plan already exists.");
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("verify-fingerprint")
  .description("Verify a source launch plan fingerprint")
  .argument("<file>", "JSON source launch plan")
  .action(async (file: string) => {
    try {
      const planPath = path.resolve(file);
      const plan = JSON.parse(
        await readFile(planPath, "utf8"),
      ) as Record<string, unknown>;
      const fingerprint = plan.fingerprint;
      if (typeof fingerprint !== "string") {
        throw new SourceRegistryError(
          "Launch plan does not contain a fingerprint.",
        );
      }
      const payload = JSON.stringify({
        source: plan.source,
        recipeName: plan.recipeName ?? null,
        targetDirectory: plan.targetDirectory ?? null,
        targetState: plan.targetState ?? null,
        publisher: plan.publisher,
        url: plan.url,
        sha256: plan.sha256,
        signed: plan.signed,
      });
      const expected = createHash("sha256").update(payload).digest("hex");
      if (fingerprint !== expected) {
        console.error(
          "Error: Source launch fingerprint mismatch; the plan may have been changed.",
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      console.log(`Source launch fingerprint verified: ${fingerprint}`);
    } catch (error) {
      if (
        error instanceof SourceRegistryError ||
        error instanceof SyntaxError
      ) {
        console.error(
          `Error: ${error instanceof SyntaxError ? "Invalid launch plan JSON." : error.message}`,
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("bundle-plans")
  .description("Create a checksum manifest for saved launch plans")
  .argument("<left>", "First launch plan JSON")
  .argument("<right>", "Second launch plan JSON")
  .requiredOption("--output <file>", "Bundle manifest output")
  .action(async (leftFile: string, rightFile: string, options: { output: string }) => {
    try {
      const bundleFiles = [path.resolve(leftFile), path.resolve(rightFile)];
      const entries = [];
      for (const filePath of bundleFiles) {
        const plan = JSON.parse(await readFile(filePath, "utf8")) as Record<string, unknown>;
        if (typeof plan.fingerprint !== "string") {
          throw new SourceRegistryError(
            "Launch plan does not contain a fingerprint.",
          );
        }
        entries.push({
          file: path.basename(filePath),
          fingerprint: plan.fingerprint,
        });
      }
      const payload = JSON.stringify({
        version: 1,
        plans: entries,
      });
      const bundle = {
        version: 1,
        sha256: createHash("sha256").update(payload).digest("hex"),
        plans: entries,
      };
      await writeFile(
        path.resolve(options.output),
        `${JSON.stringify(bundle, null, 2)}\n`,
        { encoding: "utf8", flag: "wx" },
      );
      console.log(`Saved launch plan bundle: ${path.resolve(options.output)}`);
      console.log(`SHA-256: ${bundle.sha256}`);
    } catch (error) {
      if (
        error instanceof SourceRegistryError ||
        error instanceof SyntaxError
      ) {
        console.error(
          `Error: ${error instanceof SyntaxError ? "Invalid launch plan JSON." : error.message}`,
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (isFileSystemError(error) && error.code === "EEXIST") {
        console.error("Error: Bundle output already exists.");
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("verify-bundle")
  .description("Verify a launch plan bundle checksum")
  .argument("<file>", "Launch plan bundle JSON")
  .action(async (file: string) => {
    try {
      const bundlePath = path.resolve(file);
      const bundle = JSON.parse(
        await readFile(bundlePath, "utf8"),
      ) as Record<string, unknown>;
      if (
        bundle.version !== 1 ||
        typeof bundle.sha256 !== "string" ||
        !Array.isArray(bundle.plans)
      ) {
        throw new SourceRegistryError(
          "Launch plan bundle must contain version 1, sha256, and plans.",
        );
      }
      for (const plan of bundle.plans as unknown[]) {
        if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
          throw new SourceRegistryError(
            "Launch plan bundle contains an invalid plan entry.",
          );
        }
        const entry = plan as Record<string, unknown>;
        if (
          typeof entry.file !== "string" ||
          typeof entry.fingerprint !== "string" ||
          !/^[a-f0-9]{64}$/i.test(entry.fingerprint)
        ) {
          throw new SourceRegistryError(
            "Launch plan bundle entries require file and 64-character fingerprint fields.",
          );
        }
        const planPath = path.resolve(path.dirname(bundlePath), entry.file);
        let launchPlan: Record<string, unknown>;
        try {
          launchPlan = JSON.parse(
            await readFile(planPath, "utf8"),
          ) as Record<string, unknown>;
        } catch (error) {
          throw new SourceRegistryError(
            `Launch plan bundle file is missing or invalid: ${entry.file}`,
          );
        }
        const planFingerprintPayload = JSON.stringify({
          source: launchPlan.source,
          recipeName: launchPlan.recipeName ?? null,
          targetDirectory: launchPlan.targetDirectory ?? null,
          targetState: launchPlan.targetState ?? null,
          publisher: launchPlan.publisher,
          url: launchPlan.url,
          sha256: launchPlan.sha256,
          signed: launchPlan.signed,
        });
        const planFingerprint = createHash("sha256")
          .update(planFingerprintPayload)
          .digest("hex");
        if (launchPlan.fingerprint !== planFingerprint) {
          throw new SourceRegistryError(
            `Launch plan fingerprint mismatch: ${entry.file}`,
          );
        }
        if (launchPlan.fingerprint !== entry.fingerprint) {
          throw new SourceRegistryError(
            `Bundle fingerprint mismatch: ${entry.file}`,
          );
        }
      }
      const payload = JSON.stringify({
        version: 1,
        plans: bundle.plans,
      });
      const expected = createHash("sha256").update(payload).digest("hex");
      if (bundle.sha256 !== expected) {
        console.error("Error: Launch plan bundle checksum mismatch.");
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      console.log(`Launch plan bundle verified: ${expected}`);
    } catch (error) {
      if (
        error instanceof SourceRegistryError ||
        error instanceof SyntaxError
      ) {
        console.error(
          `Error: ${error instanceof SyntaxError ? "Invalid bundle JSON." : error.message}`,
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("compare-plans")
  .description("Compare two saved source launch plans")
  .argument("<left>", "First launch plan JSON")
  .argument("<right>", "Second launch plan JSON")
  .action(async (leftFile: string, rightFile: string) => {
    try {
      const compare = async (file: string) => {
        const plan = JSON.parse(
          await readFile(path.resolve(file), "utf8"),
        ) as Record<string, unknown>;
        if (typeof plan.fingerprint !== "string") {
          throw new SourceRegistryError(
            "Launch plan does not contain a fingerprint.",
          );
        }
        const payload = JSON.stringify({
          source: plan.source,
          recipeName: plan.recipeName ?? null,
          targetDirectory: plan.targetDirectory ?? null,
          targetState: plan.targetState ?? null,
          publisher: plan.publisher,
          url: plan.url,
          sha256: plan.sha256,
          signed: plan.signed,
        });
        const fingerprint = createHash("sha256").update(payload).digest("hex");
        if (plan.fingerprint !== fingerprint) {
          throw new SourceRegistryError(
            `Launch plan ${file} fingerprint mismatch.`,
          );
        }
        return plan;
      };
      const left = await compare(leftFile);
      const right = await compare(rightFile);
      const leftFingerprint = left.fingerprint as string;
      const rightFingerprint = right.fingerprint as string;
      if (leftFingerprint !== rightFingerprint) {
        console.error("Error: Source launch plans differ.");
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      console.log("Source launch plans match.");
      console.log(`Fingerprint: ${leftFingerprint}`);
      console.log(`Target state: ${String(left.targetState ?? "(unknown)")}`);
    } catch (error) {
      if (
        error instanceof SourceRegistryError ||
        error instanceof SyntaxError
      ) {
        console.error(
          `Error: ${error instanceof SyntaxError ? "Invalid launch plan JSON." : error.message}`,
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("prune")
  .description("Preview removal of unavailable registered provenance sources")
  .option("--dry-run", "Report candidates only")
  .action(async (options: { dryRun?: boolean }) => {
    if (!options.dryRun) {
      console.error(
        "Error: Source prune is read-only. Re-run with --dry-run.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }
    try {
      const results = await refreshSourceRegistry();
      const unavailable = results.filter(
        (result) => result.status === "missing-manifest",
      );
      if (unavailable.length === 0) {
        console.log("Prune preview: no unavailable sources found.");
      } else {
        for (const result of unavailable) {
          console.log(`- ${result.name}: unavailable provenance manifest`);
        }
        console.log("Prune preview: no registry entries changed.");
      }
    } catch (error) {
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

sourceRegistryCommand
  .command("remove")
  .description("Remove a remote source registry entry")
  .argument("<name>", "Registered source name")
  .action(async (name: string) => {
    try {
      const removed = await removeSourceRegistryEntry(name);
      if (!removed) {
        console.error(`Error: Remote source "${name}" is not registered.`);
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      console.log(`Removed remote source: ${name}`);
    } catch (error) {
      if (error instanceof SourceRegistryError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

program
  .command("doctor")
  .description("Diagnose launcher environment and configuration")
  .option("--json", "Output diagnostics as JSON")
  .action(async (options: { json?: boolean }) => {
    if (options.json) {
      await diagnoseEnvironmentJson();
    } else {
      await diagnoseEnvironment();
    }
  });

program
  .command("usage")
  .description("Show local-only usage and privacy summary")
  .option("--json", "Output usage summary as JSON")
  .action(async (options: { json?: boolean }) => {
    const effective = await loadEffectiveConfig();
    const summary = {
      telemetry: false,
      templateCount: listTemplates().length,
      templates: listTemplates().map((template) => template.name),
      configSources: {
        defaultTemplate: effective.sources.defaultTemplate.kind,
        targetDirectory: effective.sources.targetDirectory.kind,
      },
    };
    if (options.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log("Telemetry: disabled");
      console.log(`Templates: ${summary.templates.join(", ")}`);
      console.log(`Template source: ${summary.configSources.defaultTemplate}`);
      console.log(`Target source: ${summary.configSources.targetDirectory}`);
    }
  });

program
  .command("status")
  .description("Inspect an existing native project")
  .argument("[directory]", "Project directory")
  .option("--json", "Output project status as JSON")
  .action(async (directory: string | undefined, options: { json?: boolean }) =>
    inspectLifecycleProject(directory, options.json),
  );

program
  .command("dev")
  .description("Run the native development command for an existing project")
  .argument("[directory]", "Project directory")
  .action(async (directory?: string) => runLifecycleDev(directory));

program
  .command("build")
  .description("Run the native build command for an existing project")
  .argument("[directory]", "Project directory")
  .action(async (directory?: string) => runLifecycleScript(directory, "build"));

program
  .command("preview")
  .description("Run the native preview command for an existing project")
  .argument("[directory]", "Project directory")
  .action(async (directory?: string) => runLifecycleScript(directory, "preview"));

program
  .command("update")
  .description("Plan a safe recipe migration without changing files")
  .argument("[directory]", "Project directory")
  .option("--dry-run", "Print the migration plan only")
  .action(async (directory: string | undefined, options: { dryRun?: boolean }) =>
    planUpdate(directory, options.dryRun),
  );

const configCommand = program
  .command("config")
  .description("Show effective personal launcher configuration")
  .option("--json", "Output configuration as JSON")
  .action(async (options: { json?: boolean }) => {
    const effective = await loadEffectiveConfig();
    if (
      effective.config.defaultTemplate &&
      !getTemplate(effective.config.defaultTemplate)
    ) {
      throw new ConfigError(
        `Configured default template "${effective.config.defaultTemplate}" is not registered.`,
        effective.sources.defaultTemplate.path ?? ".whyi.json",
      );
    }
    if (options.json) {
      console.log(JSON.stringify({
        resolvedTemplate: effective.config.defaultTemplate ?? "blog",
        resolvedTargetDirectory: effective.config.targetDirectory ?? null,
        defaultTemplate: effective.config.defaultTemplate ?? null,
        targetDirectory: effective.config.targetDirectory ?? null,
        sources: effective.sources,
        teamPolicy: effective.teamPolicy,
      }, null, 2));
      return;
    }
    console.log(`defaultTemplate: ${effective.config.defaultTemplate ?? "blog"} (${effective.sources.defaultTemplate.kind})`);
    console.log(`targetDirectory: ${effective.config.targetDirectory ?? "(required)"} (${effective.sources.targetDirectory.kind})`);
  });

configCommand
  .command("reset")
  .description("Remove project-local whyi configuration")
  .option("--local", "Reset only the project-local .whyi.json file")
  .action(async (options: { local?: boolean }) => {
    if (!options.local) {
      console.error(
        "Error: Refusing to reset configuration without --local. Use --local to remove .whyi.json.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }

    const configPath = path.join(process.cwd(), ".whyi.json");
    await rm(configPath, { force: true });
    console.log("Reset project-local configuration: .whyi.json removed.");
  });

configCommand
  .command("validate")
  .description("Validate effective launcher configuration without changing files")
  .action(async () => {
    try {
      const effective = await loadEffectiveConfig();
      if (
        effective.config.defaultTemplate &&
        !getTemplate(effective.config.defaultTemplate)
      ) {
        throw new ConfigError(
          `Configured default template "${effective.config.defaultTemplate}" is not registered.`,
          effective.sources.defaultTemplate.path ?? ".whyi.json",
        );
      }
      console.log("PASS effective configuration");
      console.log(
        `defaultTemplate: ${effective.config.defaultTemplate ?? "blog"} (${effective.sources.defaultTemplate.kind})`,
      );
      console.log(
        `targetDirectory: ${effective.config.targetDirectory ?? "(required)"} (${effective.sources.targetDirectory.kind})`,
      );
      if (effective.teamPolicy) {
        console.log(
          `teamPolicy.approvedTemplates: ${effective.teamPolicy.approvedTemplates?.join(", ") ?? "(all)"}`,
        );
        console.log(
          `teamPolicy.targetDirectoryRoot: ${effective.teamPolicy.targetDirectoryRoot ?? "(none)"}`,
        );
        if (effective.teamPolicy.sourceLockFile) {
          console.log(
            `teamPolicy.sourceLockFile: ${effective.teamPolicy.sourceLockFile}`,
          );
        }
      }
      if (!(await validateSourceRegistryLock(effective.teamPolicy))) {
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      if (!(await validateSourceBundle(effective.teamPolicy))) {
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
    } catch (error) {
      if (error instanceof ConfigError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.usage;
        return;
      }
      throw error;
    }
  });

configCommand
  .command("init")
  .description("Initialize a team configuration template")
  .option("--team", "Create .whyi/team.json")
  .action(async (options: { team?: boolean }) => {
    if (!options.team) {
      console.error(
        "Error: Refusing to initialize configuration without --team.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }

    const teamDirectory = path.join(process.cwd(), ".whyi");
    const teamConfigPath = path.join(teamDirectory, "team.json");
    const lockPath = path.join(process.cwd(), "sources.lock.json");
    const bundlePath = path.join(process.cwd(), "plans.bundle.json");
    await mkdir(teamDirectory, { recursive: true });
    try {
      let lockConfigured = false;
      try {
        await lstat(lockPath);
        lockConfigured = true;
      } catch {
        lockConfigured = false;
      }
      let bundleConfigured = false;
      try {
        await lstat(bundlePath);
        bundleConfigured = true;
      } catch {
        bundleConfigured = false;
      }
      const teamContent: Record<string, unknown> = {
        version: 1,
        defaultTemplate: "blog",
      };
      if (lockConfigured) {
        teamContent.policy = {
          sourceLockFile: "sources.lock.json",
        };
      }
      if (bundleConfigured) {
        teamContent.policy = {
          ...(teamContent.policy as Record<string, unknown> | undefined),
          sourceBundleFile: "plans.bundle.json",
        };
      }
      await writeFile(
        teamConfigPath,
        `${JSON.stringify(teamContent, null, 2)}\n`,
        { encoding: "utf8", flag: "wx" },
      );
    } catch (error) {
      if (isFileSystemError(error) && error.code === "EEXIST") {
        console.error(
          `Error: Team configuration already exists at ${teamConfigPath}.`,
        );
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      throw error;
    }
    console.log(`Initialized team configuration: ${teamConfigPath}`);
  });

configCommand
  .command("compare-audits")
  .description("Compare two saved effective config audits")
  .argument("<left>", "First config audit JSON")
  .argument("<right>", "Second config audit JSON")
  .action(async (leftFile: string, rightFile: string) => {
    try {
      const compare = async (file: string) => {
        const audit = JSON.parse(
          await readFile(path.resolve(file), "utf8"),
        ) as Record<string, unknown>;
        if (typeof audit.fingerprint !== "string") {
          throw new ConfigError(
            "Configuration audit does not contain a fingerprint.",
            path.resolve(file),
          );
        }
        const { fingerprint, ...payload } = audit;
        const expected = createHash("sha256")
          .update(JSON.stringify(payload))
          .digest("hex");
        if (fingerprint !== expected) {
          throw new ConfigError(
            "Configuration audit fingerprint mismatch.",
            path.resolve(file),
          );
        }
        return audit;
      };
      const left = await compare(leftFile);
      const right = await compare(rightFile);
      if (left.fingerprint !== right.fingerprint) {
        console.error("Error: Configuration audits differ.");
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      console.log("Configuration audits match.");
      console.log(`Fingerprint: ${String(left.fingerprint)}`);
    } catch (error) {
      if (error instanceof SyntaxError) {
        console.error("Error: Invalid configuration audit JSON.");
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (error instanceof ConfigError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

configCommand
  .command("bundle-audits")
  .description("Bundle two saved config audits with a checksum")
  .argument("<left>", "First config audit JSON")
  .argument("<right>", "Second config audit JSON")
  .requiredOption("--output <file>", "Bundle output")
  .action(async (leftFile: string, rightFile: string, options: { output: string }) => {
    try {
      const entries = [];
      for (const file of [leftFile, rightFile]) {
        const auditPath = path.resolve(file);
        const audit = JSON.parse(await readFile(auditPath, "utf8")) as Record<string, unknown>;
        if (typeof audit.fingerprint !== "string") {
          throw new ConfigError(
            "Configuration audit does not contain a fingerprint.",
            auditPath,
          );
        }
        entries.push({
          file: path.basename(auditPath),
          fingerprint: audit.fingerprint,
        });
      }
      const payload = JSON.stringify({ version: 1, audits: entries });
      const bundle = {
        version: 1,
        sha256: createHash("sha256").update(payload).digest("hex"),
        audits: entries,
      };
      await writeFile(
        path.resolve(options.output),
        `${JSON.stringify(bundle, null, 2)}\n`,
        { encoding: "utf8", flag: "wx" },
      );
      console.log(`Saved config audit bundle: ${path.resolve(options.output)}`);
      console.log(`SHA-256: ${bundle.sha256}`);
    } catch (error) {
      if (error instanceof SyntaxError) {
        console.error("Error: Invalid configuration audit JSON.");
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (error instanceof ConfigError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (isFileSystemError(error) && error.code === "EEXIST") {
        console.error("Error: Config audit bundle output already exists.");
        process.exitCode = EXIT_CODES.conflict;
        return;
      }
      throw error;
    }
  });

configCommand
  .command("verify-audit-bundle")
  .description("Verify a bundle of saved configuration audits")
  .argument("<file>", "Configuration audit bundle JSON")
  .action(async (file: string) => {
    try {
      const bundlePath = path.resolve(file);
      const bundle = JSON.parse(
        await readFile(bundlePath, "utf8"),
      ) as Record<string, unknown>;
      if (
        bundle.version !== 1 ||
        typeof bundle.sha256 !== "string" ||
        !Array.isArray(bundle.audits)
      ) {
        throw new ConfigError(
          "Configuration audit bundle must contain version 1, sha256, and audits.",
          bundlePath,
        );
      }
      for (const entry of bundle.audits as unknown[]) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          throw new ConfigError(
            "Configuration audit bundle contains an invalid entry.",
            bundlePath,
          );
        }
        const value = entry as Record<string, unknown>;
        if (
          typeof value.file !== "string" ||
          typeof value.fingerprint !== "string" ||
          !/^[a-f0-9]{64}$/i.test(value.fingerprint)
        ) {
          throw new ConfigError(
            "Configuration audit bundle entries require file and 64-character fingerprint fields.",
            bundlePath,
          );
        }
        const auditPath = path.resolve(path.dirname(bundlePath), value.file);
        let audit: Record<string, unknown>;
        try {
          audit = JSON.parse(await readFile(auditPath, "utf8")) as Record<string, unknown>;
        } catch {
          throw new ConfigError(
            `Configuration audit bundle file is missing or invalid: ${value.file}`,
            bundlePath,
          );
        }
        if (typeof audit.fingerprint !== "string") {
          throw new ConfigError(
            `Configuration audit file lacks a fingerprint: ${value.file}`,
            bundlePath,
          );
        }
        const { fingerprint, ...payload } = audit;
        const expected = createHash("sha256")
          .update(JSON.stringify(payload))
          .digest("hex");
        if (fingerprint !== expected || fingerprint !== value.fingerprint) {
          throw new ConfigError(
            `Configuration audit bundle fingerprint mismatch: ${value.file}`,
            bundlePath,
          );
        }
      }
      const payload = JSON.stringify({
        version: 1,
        audits: bundle.audits,
      });
      const expectedBundleSha = createHash("sha256")
        .update(payload)
        .digest("hex");
      if (bundle.sha256 !== expectedBundleSha) {
        throw new ConfigError(
          "Configuration audit bundle checksum mismatch.",
          bundlePath,
        );
      }
      console.log("Configuration audit bundle verified.");
    } catch (error) {
      if (error instanceof SyntaxError) {
        console.error("Error: Invalid configuration audit bundle JSON.");
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (error instanceof ConfigError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

configCommand
  .command("verify-audit")
  .description("Verify a saved effective configuration audit fingerprint")
  .argument("<file>", "Saved configuration audit JSON")
  .action(async (file: string) => {
    try {
      const auditPath = path.resolve(file);
      const parsed = JSON.parse(
        await readFile(auditPath, "utf8"),
      ) as Record<string, unknown>;
      if (typeof parsed.fingerprint !== "string") {
        throw new ConfigError(
          "Configuration audit does not contain a fingerprint.",
          auditPath,
        );
      }
      const { fingerprint, ...payload } = parsed;
      const expected = createHash("sha256")
        .update(JSON.stringify(payload))
        .digest("hex");
      if (fingerprint !== expected) {
        console.error(
          "Error: Configuration audit fingerprint mismatch.",
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      console.log(`Configuration audit fingerprint verified: ${fingerprint}`);
    } catch (error) {
      if (error instanceof SyntaxError) {
        console.error(
          "Error: Invalid configuration audit JSON.",
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      if (error instanceof ConfigError) {
        console.error(
          `Error: ${error.message}`,
        );
        process.exitCode = EXIT_CODES.validation;
        return;
      }
      throw error;
    }
  });

configCommand
  .command("migrate")
  .description("Preview configuration migration without changing files")
  .option("--dry-run", "Print the migration plan only")
  .action(async (options: { dryRun?: boolean }) => {
    if (!options.dryRun) {
      console.error(
        "Error: Configuration migration is read-only. Re-run with --dry-run.",
      );
      process.exitCode = EXIT_CODES.usage;
      return;
    }

    const candidates = [
      path.join(process.cwd(), ".whyi.json"),
      path.join(process.cwd(), ".whyi", "team.json"),
    ];
    let findings = 0;
    for (const configPath of candidates) {
      let contents: string;
      try {
        contents = await readFile(configPath, "utf8");
      } catch (error) {
        if (isFileSystemError(error) && error.code === "ENOENT") {
          continue;
        }
        throw error;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(contents);
      } catch (error) {
        console.log(
          `- ${configPath}: invalid JSON; manual review required`,
        );
        findings += 1;
        continue;
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        console.log(
          `- ${configPath}: expected a JSON object; manual review required`,
        );
        findings += 1;
        continue;
      }

      const object = parsed as Record<string, unknown>;
      const changes: string[] = [];
      if (object.version !== 1) {
        changes.push(
          object.version === undefined
            ? 'add "version": 1'
            : `replace unsupported version ${String(object.version)} with 1`,
        );
      }
      if (typeof object.template === "string") {
        changes.push('replace alias "template" with "defaultTemplate"');
      }
      if (typeof object.directory === "string") {
        changes.push('replace alias "directory" with "targetDirectory"');
      }
      if (
        object.launch &&
        typeof object.launch === "object" &&
        !Array.isArray(object.launch)
      ) {
        changes.push('flatten supported "launch" fields to top level');
      }
      if (changes.length === 0) {
        console.log(`- ${configPath}: no migration needed`);
      } else {
        findings += changes.length;
        console.log(`- ${configPath}:`);
        for (const change of changes) {
          console.log(`  - ${change}`);
        }
      }
    }

    console.log(
      findings === 0
        ? "Migration preview: no configuration migration needed."
        : "Migration preview: no files changed; apply changes explicitly in a future migration.",
    );
  });

configCommand
  .command("audit")
  .description("Audit effective team configuration and source lock")
  .option("--json", "Output configuration audit as JSON")
  .option("--save <file>", "Save audit JSON")
  .action(async (options: { json?: boolean; save?: string }) => {
    try {
      const jsonOutput = options.json || process.argv.includes("--json");
      const effective = await loadEffectiveConfig();
      const violations: string[] = [];
      const template = effective.config.defaultTemplate ?? "blog";
      if (
        effective.teamPolicy?.approvedTemplates &&
        !effective.teamPolicy.approvedTemplates.includes(template)
      ) {
        violations.push(`template:${template}`);
      }
      const targetDirectory = effective.config.targetDirectory;
      if (effective.teamPolicy?.targetDirectoryRoot && targetDirectory) {
        const relative = path.relative(
          effective.teamPolicy.targetDirectoryRoot,
          targetDirectory,
        );
        if (
          relative === ".." ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative)
        ) {
          violations.push(`target:${targetDirectory}`);
        }
      }
      const lockValid =
        await validateSourceRegistryLock(effective.teamPolicy);
      if (!lockValid) {
        violations.push("source-lock");
      }
      const bundleValid =
        await validateSourceBundle(effective.teamPolicy);
      if (!bundleValid) {
        violations.push("source-bundle");
      }
      let sourceBundleSha256: string | null = null;
      if (effective.teamPolicy?.sourceBundleFile) {
        try {
          const bundle = JSON.parse(
            await readFile(effective.teamPolicy.sourceBundleFile, "utf8"),
          ) as Record<string, unknown>;
          if (typeof bundle.sha256 === "string") {
            sourceBundleSha256 = bundle.sha256;
          }
        } catch {
          sourceBundleSha256 = null;
        }
      }
      const audit = {
        defaultTemplate: template,
        targetDirectory: targetDirectory ?? null,
        sources: effective.sources,
        teamPolicy: effective.teamPolicy,
        sourceLockValid: lockValid,
        sourceBundleValid: bundleValid,
        sourceBundleSha256,
        violations,
      };
      const auditWithFingerprint = {
        ...audit,
        fingerprint: createHash("sha256")
          .update(JSON.stringify(audit))
          .digest("hex"),
      };
      if (options.save) {
        try {
          await writeFile(
            path.resolve(options.save),
            `${JSON.stringify(auditWithFingerprint, null, 2)}\n`,
            { encoding: "utf8", flag: "wx" },
          );
          console.log(`Saved configuration audit: ${path.resolve(options.save)}`);
        } catch (error) {
          if (isFileSystemError(error) && error.code === "EEXIST") {
            console.error("Error: Saved configuration audit already exists.");
            process.exitCode = EXIT_CODES.conflict;
            return;
          }
          throw error;
        }
      }
      if (jsonOutput) {
        console.log(JSON.stringify(auditWithFingerprint, null, 2));
      } else {
        console.log(`Template: ${template}`);
        console.log(`Fingerprint: ${auditWithFingerprint.fingerprint}`);
        console.log(`Target: ${targetDirectory ?? "(required)"}`);
        console.log(`Source lock valid: ${lockValid ? "yes" : "no"}`);
        console.log(`Source bundle valid: ${bundleValid ? "yes" : "no"}`);
        if (sourceBundleSha256) {
          console.log(`Source bundle SHA-256: ${sourceBundleSha256}`);
        }
        console.log(
          violations.length === 0
            ? "Audit violations: none"
            : `Audit violations: ${violations.join(", ")}`,
        );
      }
      process.exitCode =
        violations.length === 0 ? EXIT_CODES.success : EXIT_CODES.usage;
    } catch (error) {
      if (error instanceof ConfigError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.usage;
        return;
      }
      throw error;
    }
  });

configCommand
  .command("policy")
  .description("Audit effective team policy")
  .option("--json", "Output policy audit as JSON")
  .action(async (options: { json?: boolean }) => {
    try {
      const jsonOutput = options.json || process.argv.includes("--json");
      const effective = await loadEffectiveConfig();
      const policy = effective.teamPolicy;
      const violations: string[] = [];
      const template = effective.config.defaultTemplate ?? "blog";
      const targetDirectory = effective.config.targetDirectory;

      if (
        policy?.approvedTemplates &&
        !policy.approvedTemplates.includes(template)
      ) {
        violations.push(`template:${template}`);
      }
      if (policy?.targetDirectoryRoot && targetDirectory) {
        const relative = path.relative(
          policy.targetDirectoryRoot,
          targetDirectory,
        );
        if (
          relative === ".." ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative)
        ) {
          violations.push(`target:${targetDirectory}`);
        }
      }
      const lockValid = await validateSourceRegistryLock(policy);
      if (!lockValid) {
        violations.push("source-lock");
      }
      const bundleValid = await validateSourceBundle(policy);
      if (!bundleValid) {
        violations.push("source-bundle");
      }
      let sourceBundleSha256: string | null = null;
      if (policy?.sourceBundleFile) {
        try {
          const bundle = JSON.parse(
            await readFile(policy.sourceBundleFile, "utf8"),
          ) as Record<string, unknown>;
          if (typeof bundle.sha256 === "string") {
            sourceBundleSha256 = bundle.sha256;
          }
        } catch {
          sourceBundleSha256 = null;
        }
      }

      const audit = {
        source: policy
          ? path.join(process.cwd(), ".whyi", "team.json")
          : null,
        policy,
        requireSignedRemoteSources:
          policy?.requireSignedRemoteSources ?? false,
        sourceLockValid: lockValid,
        sourceBundleValid: bundleValid,
        sourceBundleSha256,
        effectiveTemplate: template,
        effectiveTargetDirectory: targetDirectory ?? null,
        violations,
      };
      const auditWithFingerprint = {
        ...audit,
        fingerprint: createHash("sha256")
          .update(JSON.stringify(audit))
          .digest("hex"),
      };

      if (jsonOutput) {
        console.log(JSON.stringify(auditWithFingerprint, null, 2));
      } else if (!policy) {
        console.log("Policy: none");
      } else {
        console.log(
          `Approved templates: ${policy.approvedTemplates?.join(", ") ?? "(all)"}`,
        );
        console.log(
          `Require signed remote sources: ${policy.requireSignedRemoteSources ? "yes" : "no"}`,
        );
        console.log(
          `Target directory root: ${policy.targetDirectoryRoot ?? "(none)"}`,
        );
        console.log(`Source lock valid: ${lockValid ? "yes" : "no"}`);
        console.log(`Source bundle valid: ${bundleValid ? "yes" : "no"}`);
        if (sourceBundleSha256) {
          console.log(`Source bundle SHA-256: ${sourceBundleSha256}`);
        }
        console.log(`Source lock valid: ${lockValid ? "yes" : "no"}`);
        console.log(`Source bundle valid: ${bundleValid ? "yes" : "no"}`);
        console.log(
          violations.length === 0
            ? "Policy violations: none"
            : `Policy violations: ${violations.join(", ")}`,
        );
      }

      process.exitCode =
        violations.length === 0 ? EXIT_CODES.success : EXIT_CODES.usage;
    } catch (error) {
      if (error instanceof ConfigError) {
        console.error(`Error: ${error.message}`);
        process.exitCode = EXIT_CODES.usage;
        return;
      }
      throw error;
    }
  });

startCommand
  .command("blog")
  .description("Create and validate a static Astro blog")
  .addHelpText(
    "after",
    "\nRequirements: Node.js 22.19+ and npm 9.6.5+.\nThe target must be empty or not exist; dependencies are installed and the production build is verified.",
  )
  .option("--dry-run", "Show the launch plan without creating files")
  .option("--name <name>", "Explicit project name")
  .option("--json", "Output a dry-run plan as JSON")
  .argument("[directory]", "Directory for the new blog")
  .action(async (directory: string | undefined, options: { dryRun?: boolean; name?: string; json?: boolean }) =>
    launchTemplate("blog", directory, undefined, "command", options.dryRun, options.name, options.json),
  );

startCommand
  .command("static")
  .description("Create and validate a static Astro site")
  .addHelpText(
    "after",
    "\nRequirements: Node.js 22.19+ and npm 9.6.5+.\nThe target must be empty or not exist; dependencies are installed and the production build is verified.",
  )
  .option("--dry-run", "Show the launch plan without creating files")
  .option("--name <name>", "Explicit project name")
  .option("--json", "Output a dry-run plan as JSON")
  .argument("[directory]", "Directory for the new static site")
  .action(async (directory: string | undefined, options: { dryRun?: boolean; name?: string; json?: boolean }) =>
    launchTemplate("static", directory, undefined, "command", options.dryRun, options.name, options.json),
  );

startCommand
  .command("api")
  .description("Create and validate a native Node.js API")
  .addHelpText(
    "after",
    "\nRequirements: Node.js 22.19+ and npm 9.6.5+.\nThe target must be empty or not exist; dependencies are installed and the native build is verified.",
  )
  .option("--dry-run", "Show the launch plan without creating files")
  .option("--name <name>", "Explicit project name")
  .option("--json", "Output a dry-run plan as JSON")
  .argument("[directory]", "Directory for the new API")
  .action(async (directory: string | undefined, options: { dryRun?: boolean; name?: string; json?: boolean }) =>
    launchTemplate("api", directory, undefined, "command", options.dryRun, options.name, options.json),
  );

startCommand
  .command("web")
  .description("Create and validate a Vite web application")
  .addHelpText(
    "after",
    "\nRequirements: Node.js 22.19+ and npm 9.6.5+.\nThe target must be empty or not exist; dependencies are installed and the production build is verified.",
  )
  .option("--dry-run", "Show the launch plan without creating files")
  .option("--name <name>", "Explicit project name")
  .option("--json", "Output a dry-run plan as JSON")
  .argument("[directory]", "Directory for the new web application")
  .action(async (directory: string | undefined, options: { dryRun?: boolean; name?: string; json?: boolean }) =>
    launchTemplate("web", directory, undefined, "command", options.dryRun, options.name, options.json),
  );

startCommand
  .command("docs")
  .description("Create and validate a static documentation site")
  .addHelpText(
    "after",
    "\nRequirements: Node.js 22.19+ and npm 9.6.5+.\nThe target must be empty or not exist; dependencies are installed and the production build is verified.",
  )
  .option("--dry-run", "Show the launch plan without creating files")
  .option("--name <name>", "Explicit project name")
  .option("--json", "Output a dry-run plan as JSON")
  .argument("[directory]", "Directory for the new documentation site")
  .action(async (directory: string | undefined, options: { dryRun?: boolean; name?: string; json?: boolean }) =>
    launchTemplate("docs", directory, undefined, "command", options.dryRun, options.name, options.json),
  );

startCommand
  .command("cli")
  .description("Create and validate a native Node.js CLI")
  .addHelpText(
    "after",
    "\nRequirements: Node.js 22.19+ and npm 9.6.5+.\nThe target must be empty or not exist; dependencies are installed and the native build is verified.",
  )
  .option("--dry-run", "Show the launch plan without creating files")
  .option("--name <name>", "Explicit project name")
  .option("--json", "Output a dry-run plan as JSON")
  .argument("[directory]", "Directory for the new CLI")
  .action(async (directory: string | undefined, options: { dryRun?: boolean; name?: string; json?: boolean }) =>
    launchTemplate("cli", directory, undefined, "command", options.dryRun, options.name, options.json),
  );

for (const recipe of localRecipes) {
  startCommand
    .command(recipe.name)
    .description(recipe.description)
    .addHelpText(
      "after",
      `\nRequirements: Node.js ${recipe.nodeMinimum.replace(/\.0$/, "")}+ and npm ${recipe.npmMinimum}+.\nThe target must be empty or not exist; dependencies are installed and the local build is verified.`,
    )
    .option("--dry-run", "Show the launch plan without creating files")
    .option("--name <name>", "Explicit project name")
    .option("--json", "Output a dry-run plan as JSON")
    .argument("[directory]", `Directory for the ${recipe.name} project`)
    .action(async (directory: string | undefined, options: { dryRun?: boolean; name?: string; json?: boolean }) =>
      launchTemplate(recipe.name, directory, undefined, "command", options.dryRun, options.name, options.json),
    );
}

async function planUpdate(
  directory: string | undefined,
  dryRun: boolean | undefined,
): Promise<void> {
  if (!dryRun) {
    console.error(
      "Error: Update planning is read-only. Re-run with --dry-run.",
    );
    process.exitCode = EXIT_CODES.usage;
    return;
  }

  const targetDirectory = await lifecycleDirectory(directory);
  const project = await recognizeLifecycleProject(targetDirectory);
  if (!project || project.kind === "unknown") {
    console.error(
      `Error: No recognized generated project was found at ${targetDirectory}.`,
    );
    process.exitCode = EXIT_CODES.conflict;
    return;
  }

  let packageJson: {
    scripts?: Record<string, unknown>;
  };
  try {
    packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
  } catch {
    console.error(
      `Error: Could not inspect package.json at ${targetDirectory}.`,
    );
    process.exitCode = EXIT_CODES.execution;
    return;
  }

  const template = getTemplate(project.kind);
  if (!template) {
    console.error(
      `Error: The recognized recipe "${project.kind}" is not registered.`,
    );
    process.exitCode = EXIT_CODES.execution;
    return;
  }

  const expectedScripts: Record<string, string> =
    project.kind === "api"
      ? { dev: "node --watch src/server.mjs", build: "node scripts/build.mjs", start: "node dist/server.mjs" }
      : project.kind === "web"
        ? { dev: "vite", build: "vite build", preview: "vite preview" }
        : { dev: "astro dev", build: "astro build", preview: "astro preview" };

  console.log(`Update plan: ${project.kind} project at ${targetDirectory}`);
  let driftFound = false;
  for (const [name, expected] of Object.entries(expectedScripts)) {
    const actual = packageJson.scripts?.[name];
    if (actual !== expected) {
      driftFound = true;
      console.log(
        `- package script "${name}": ${typeof actual === "string" ? `found "${actual}"` : "missing"}; expected "${expected}"`,
      );
    } else {
      console.log(`- package script "${name}": matches`);
    }
  }

  for (const output of template.buildOutputs) {
    try {
      await lstat(path.join(targetDirectory, output));
      console.log(`- build output "${output}": present`);
    } catch {
      driftFound = true;
      console.log(`- build output "${output}": missing`);
    }
  }

  console.log(
    driftFound
      ? "Update plan: no files changed; review drift before applying a migration."
      : "Update plan: no drift detected; no migration changes are needed.",
  );
}

async function lifecycleDirectory(directory?: string): Promise<string> {
  if (directory) {
    return path.resolve(directory);
  }
  const effective = await loadEffectiveConfig();
  return effective.config.targetDirectory ?? process.cwd();
}

interface LifecycleProject {
  kind: "blog" | "static" | "api" | "web" | "docs" | "cli" | "unknown";
  packageName: string;
  devScript: string;
}

async function inspectLifecycleProject(
  directory?: string,
  jsonOutput = false,
): Promise<void> {
  const targetDirectory = await lifecycleDirectory(directory);
  let partial: { template: string; phase: string } | undefined;
  let partialInvalid = false;
  try {
    partial = await readPartialState(targetDirectory);
    if (!jsonOutput) {
      console.log(`Partial launch: ${partial.template}`);
      console.log(`Partial phase: ${partial.phase}`);
      console.log("Recovery: inspect or fix generated files; do not reuse this target with launch until state is handled.");
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      partialInvalid = true;
      if (!jsonOutput) {
        console.log("Partial launch: unknown");
        console.log("Partial phase: unknown");
        console.log("Recovery: inspect .whyi-partial.json and project files before retrying.");
      }
    }
  }
  const project = await recognizeLifecycleProject(targetDirectory);
  if (!project) {
    if (jsonOutput) {
      console.log(JSON.stringify({
        project: targetDirectory,
        type: null,
        package: null,
        developmentCommand: null,
        partial: partialInvalid
          ? { template: null, phase: null, invalid: true }
          : partial
            ? { ...partial, invalid: false }
            : null,
        nextSteps: [],
      }, null, 2));
    }
    console.error(
      `Error: No supported native project was found at ${targetDirectory}. Supported projects have a package.json with a dev script.`,
    );
    process.exitCode = EXIT_CODES.conflict;
    return;
  }

  const template = getTemplate(project.kind);
  const nextSteps = template?.nextSteps ?? [];
  if (jsonOutput) {
    console.log(JSON.stringify({
      project: targetDirectory,
      type: project.kind,
      package: project.packageName,
      developmentCommand: "npm run dev",
      partial: partialInvalid
        ? { template: null, phase: null, invalid: true }
        : partial
          ? { ...partial, invalid: false }
          : null,
      nextSteps,
    }, null, 2));
    return;
  }
  console.log(`Project: ${targetDirectory}`);
  console.log(`Type: ${project.kind}`);
  console.log(`Package: ${project.packageName}`);
  console.log(`Development command: npm run dev`);
  if (template) {
    for (const step of template.nextSteps) {
      console.log(`Next step: ${step}`);
    }
  }
}

async function runLifecycleDev(directory?: string): Promise<void> {
  const targetDirectory = await lifecycleDirectory(directory);
  const project = await recognizeLifecycleProject(targetDirectory);
  if (!project) {
    console.error(
      `Error: No supported native project was found at ${targetDirectory}. Run \`whyi status ${JSON.stringify(targetDirectory)}\` for details.`,
    );
    process.exitCode = EXIT_CODES.conflict;
    return;
  }

  console.log(`Running native development command in ${targetDirectory}`);
  const result = await runNativeNpm(["run", "dev"], targetDirectory);
  if (cancellationRequested || result.signal === "SIGINT") {
    reportCancellation("Native development command", targetDirectory);
  } else if (result.code !== 0) {
    console.error(
      `Error: Native development command failed${result.signal ? ` (${result.signal})` : ` with exit code ${result.code}`}.`,
    );
    process.exitCode = EXIT_CODES.execution;
  }
}

async function runLifecycleScript(
  directory: string | undefined,
  scriptName: "build" | "preview",
): Promise<void> {
  const targetDirectory = await lifecycleDirectory(directory);
  const project = await recognizeLifecycleProject(targetDirectory);
  if (!project) {
    console.error(
      `Error: No supported native project was found at ${targetDirectory}.`,
    );
    process.exitCode = EXIT_CODES.conflict;
    return;
  }

  let packageJson: { scripts?: Record<string, unknown> };
  try {
    packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
  } catch {
    console.error(
      `Error: Could not inspect the package scripts at ${targetDirectory}.`,
    );
    process.exitCode = EXIT_CODES.execution;
    return;
  }
  if (
    !packageJson.scripts ||
    typeof packageJson.scripts[scriptName] !== "string"
  ) {
    console.error(
      `Error: The recognized project does not define a native "${scriptName}" script.`,
    );
    process.exitCode = EXIT_CODES.validation;
    return;
  }

  console.log(
    `Running native ${scriptName} command in ${targetDirectory}`,
  );
  const result = await runNativeNpm(["run", scriptName], targetDirectory);
  if (cancellationRequested || result.signal === "SIGINT") {
    reportCancellation(`Native ${scriptName} command`, targetDirectory);
  } else if (result.error) {
    console.error(
      `Error: Could not start native ${scriptName} command: ${result.error.message}`,
    );
    process.exitCode = EXIT_CODES.execution;
  } else if (result.code !== 0) {
    console.error(
      `Error: Native ${scriptName} command failed${result.signal ? ` (${result.signal})` : ` with exit code ${result.code}`}.`,
    );
    process.exitCode = EXIT_CODES.execution;
  }
}

async function recognizeLifecycleProject(
  targetDirectory: string,
): Promise<LifecycleProject | undefined> {
  try {
    const stat = await lstat(targetDirectory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      return undefined;
    }
  } catch (error) {
    if (isFileSystemError(error) && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }

  let packageJson: {
    name?: unknown;
    scripts?: Record<string, unknown>;
    dependencies?: Record<string, unknown>;
  };
  try {
    packageJson = JSON.parse(
      await readFile(path.join(targetDirectory, "package.json"), "utf8"),
    );
  } catch (error) {
    if (isFileSystemError(error) && error.code === "ENOENT") {
      return undefined;
    }
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }

  if (
    !packageJson ||
    typeof packageJson.name !== "string" ||
    !packageJson.scripts ||
    typeof packageJson.scripts.dev !== "string"
  ) {
    return undefined;
  }

  let kind: LifecycleProject["kind"] = "unknown";
  try {
    await lstat(path.join(targetDirectory, "astro.config.mjs"));
    if (
      await fileExists(path.join(targetDirectory, "src/pages/blog"))
    ) {
      kind = "blog";
    } else if (
      await fileExists(path.join(targetDirectory, "src/pages/guides/getting-started.astro"))
    ) {
      kind = "docs";
    } else {
      kind = "static";
    }
  } catch {
    try {
      await lstat(path.join(targetDirectory, "src/server.mjs"));
      kind = "api";
    } catch {
      try {
        await lstat(path.join(targetDirectory, "vite.config.js"));
        kind = "web";
      } catch {
        try {
          await lstat(path.join(targetDirectory, "src/cli.mjs"));
          kind = "cli";
        } catch {
          kind = "unknown";
        }
      }
    }
  }

  if (kind === "unknown") {
    return undefined;
  }

  return {
    kind,
    packageName: packageJson.name,
    devScript: packageJson.scripts.dev,
  };
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await lstat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function promptInteractive(
  readline: ReturnType<typeof createInterface> | undefined,
  pipedAnswers: string[] | undefined,
  label: string,
  defaultValue: string,
): Promise<string> {
  if (pipedAnswers) {
    const answer = pipedAnswers.shift()?.trim() ?? "";
    return answer || defaultValue;
  }
  if (!readline) {
    return defaultValue;
  }
  const answer = await new Promise<string>((resolve) => {
    readline.question(`${label} [${defaultValue}]: `, resolve);
  });
  return answer.trim() || defaultValue;
}

async function launchTemplate(
  templateName: string,
  directory?: string,
  providedEffective?: Awaited<ReturnType<typeof loadEffectiveConfig>>,
  templateSource: "command" | "config" = "command",
  dryRun = false,
  projectNameOverride?: string,
  jsonOutput = false,
): Promise<void> {
  const template = getTemplate(templateName);
  if (!template) {
    console.error(`Error: The ${templateName} template is not registered.`);
    process.exitCode = EXIT_CODES.execution;
    return;
  }
  if (
    projectNameOverride !== undefined &&
    !isValidProjectName(projectNameOverride)
  ) {
    console.error(
      "Error: Project name must be 1-214 characters and contain no control characters.",
    );
    process.exitCode = EXIT_CODES.usage;
    return;
  }
  if (jsonOutput && !dryRun) {
    console.error("Error: --json requires --dry-run.");
    process.exitCode = EXIT_CODES.usage;
    return;
  }

  const effective = providedEffective ?? await loadEffectiveConfig();
  if (!directory && !effective.config.targetDirectory) {
    console.error(
      'Error: required argument <directory>. Pass <directory> or set "targetDirectory" in .whyi.json.',
    );
    process.exitCode = EXIT_CODES.usage;
    return;
  }
  const targetDirectory = directory
    ? path.resolve(directory)
    : effective.config.targetDirectory as string;
  if (!(await validateSourceRegistryLock(effective.teamPolicy))) {
    process.exitCode = EXIT_CODES.conflict;
    return;
  }
  if (!(await validateSourceBundle(effective.teamPolicy))) {
    process.exitCode = EXIT_CODES.conflict;
    return;
  }
  if (!validateTeamPolicy(effective.teamPolicy, templateName, targetDirectory)) {
    process.exitCode = EXIT_CODES.usage;
    return;
  }
  if (!jsonOutput) {
    console.log(
      `Configuration: template=${templateName} (${templateSource})`,
    );
    console.log(
      `Configuration: targetDirectory=${targetDirectory} (${directory ? "command" : effective.sources.targetDirectory.kind})`,
    );
  }
  let targetState;

  try {
    targetState = await inspectLaunchTarget(targetDirectory);
  } catch (error) {
    if (!isFileSystemError(error)) {
      throw error;
    }
    if (error.code !== "ENOENT") {
      if (error.code === "ENOTDIR") {
        console.error(`Error: Target is not a directory: ${targetDirectory}`);
        process.exitCode = EXIT_CODES.conflict;
      } else if (error.code === "ENOTEMPTY") {
        console.error(`Error: Directory is not empty: ${targetDirectory}`);
        process.exitCode = EXIT_CODES.conflict;
      } else {
        reportFileSystemError(error, targetDirectory);
      }
      return;
    }
    targetState = { exists: false, partial: false };
  }

  if (targetState.partial) {
    let phase = "unknown";
    try {
      phase = (await readPartialState(targetDirectory)).phase;
    } catch {
      phase = "unknown";
    }
    console.error(
      `Error: Partial project state was detected (${phase}). Remove ${PARTIAL_STATE_FILE} and any generated files intentionally, or start in a new empty directory.`,
    );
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

  const fallbackName =
    templateName === "blog"
      ? "my-blog"
      : templateName === "static"
        ? "my-site"
        : templateName === "api"
          ? "my-api"
          : templateName === "docs"
            ? "my-docs"
            : templateName === "cli"
              ? "my-cli"
              : "my-web";
  const projectName = projectNameOverride
    ?.trim()
    || path.basename(targetDirectory)
    || fallbackName;
  const packageName = toPackageName(projectName, fallbackName);
  const recipeFiles = template.createFiles(projectName, packageName);

  if (dryRun) {
    if (jsonOutput) {
      console.log(JSON.stringify({
        dryRun: true,
        template: templateName,
        targetDirectory,
        targetState: targetState.exists ? "empty" : "missing",
        projectName,
        packageName,
        fileCount: recipeFiles.length,
        buildDescription: template.buildDescription,
        buildOutputs: template.buildOutputs,
        nextSteps: template.nextSteps,
      }, null, 2));
    } else {
      console.log(
        templateName === "blog"
          ? `Plan: Create and validate an Astro blog at ${targetDirectory}`
          : `Plan: ${template.description} at ${targetDirectory}`,
      );
      if (!targetState.exists) {
        console.log("- Create the target directory");
      }
      console.log(`- Write ${recipeFiles.length} project files`);
      console.log("- Install dependencies with npm");
      console.log(`- Run the ${template.buildDescription}`);
      console.log(
        templateName === "blog" || templateName === "static"
          ? `- Verify generated ${templateName} pages`
          : `- Verify generated ${templateName} project`,
      );
      console.log("Dry run: no files or dependencies were changed.");
    }
    return;
  }
  console.log(
    templateName === "blog"
      ? `Plan: Create and validate an Astro blog at ${targetDirectory}`
      : `Plan: ${template.description} at ${targetDirectory}`,
  );
  if (!targetState.exists) {
    console.log("- Create the target directory");
  }
  console.log(`- Write ${recipeFiles.length} project files`);
  console.log("- Install dependencies with npm");
  console.log(`- Run the ${template.buildDescription}`);
  console.log(
    templateName === "blog" || templateName === "static"
      ? `- Verify generated ${templateName} pages`
      : `- Verify generated ${templateName} project`,
  );

  try {
    await writeRecipeFiles(
      targetDirectory,
      targetState,
      recipeFiles,
      template.name,
      () => cancellationRequested,
      (operation) => reportCancellation(operation, targetDirectory),
    );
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

  await markPartialPhase(targetDirectory, template.name, "dependency-install");
  const installResult = await runNpm(
    ["install", "--no-audit", "--no-fund"],
    targetDirectory,
  );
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
    validation = await validateBuildOutputs(
      targetDirectory,
      template.buildOutputs,
      () => cancellationRequested,
      (operation) => reportCancellation(operation, targetDirectory),
    );
  } catch (error) {
    if (!isFileSystemError(error)) {
      throw error;
    }
    reportFileSystemError(error, targetDirectory);
    return;
  }
  if (!validation.valid) {
    if (validation.missing) {
      console.error(
        `Error: Project validation failed; expected ${validation.missing} was not generated.`,
      );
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

try {
  if (localRecipeLoadError) {
    console.error(`Error: ${localRecipeLoadError.message}`);
    process.exitCode = EXIT_CODES.usage;
  } else {
    await program.parseAsync();
  }
} catch (error) {
  if (error instanceof CommanderError) {
    process.exitCode =
      error.code === "commander.helpDisplayed" || error.code === "commander.version"
        ? EXIT_CODES.success
        : EXIT_CODES.usage;
  } else if (error instanceof ConfigError) {
    console.error(`Error: ${error.message}`);
    process.exitCode = EXIT_CODES.usage;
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

function runNativeNpm(args: string[], cwd: string): Promise<ProcessResult> {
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

function validateTeamPolicy(
  policy: TeamPolicy | null,
  templateName: string,
  targetDirectory: string,
): boolean {
  if (!policy) {
    return true;
  }

  if (
    policy.approvedTemplates &&
    !policy.approvedTemplates.includes(templateName)
  ) {
    console.error(
      `Error: Team policy does not approve template "${templateName}". Approved templates: ${policy.approvedTemplates.join(", ")}.`,
    );
    return false;
  }

  if (policy.targetDirectoryRoot) {
    const relative = path.relative(
      policy.targetDirectoryRoot,
      targetDirectory,
    );
    if (
      relative === ".." ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    ) {
      console.error(
        `Error: Team policy requires targets inside ${policy.targetDirectoryRoot}.`,
      );
      return false;
    }
  }

  return true;
}

async function validateSourceBundle(
  policy: TeamPolicy | null,
): Promise<boolean> {
  if (!policy?.sourceBundleFile) {
    return true;
  }
  let bundle: Record<string, unknown>;
  try {
    bundle = JSON.parse(
      await readFile(policy.sourceBundleFile, "utf8"),
    ) as Record<string, unknown>;
  } catch (error) {
    console.error(
      `Error: Could not read required source bundle ${policy.sourceBundleFile}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return false;
  }
  if (
    bundle.version !== 1 ||
    typeof bundle.sha256 !== "string" ||
    !Array.isArray(bundle.plans)
  ) {
    console.error(
      `Error: Source bundle ${policy.sourceBundleFile} is invalid.`,
    );
    return false;
  }
  const payload = JSON.stringify({
    version: 1,
    plans: bundle.plans,
  });
  const sha256 = createHash("sha256").update(payload).digest("hex");
  if (bundle.sha256 !== sha256) {
    console.error(
      `Error: Source bundle checksum mismatch at ${policy.sourceBundleFile}.`,
    );
    return false;
  }
  return true;
}

async function validateSourceRegistryLock(
  policy: TeamPolicy | null,
): Promise<boolean> {
  if (!policy?.sourceLockFile) {
    return true;
  }
  let lock: Record<string, unknown>;
  try {
    lock = JSON.parse(
      await readFile(policy.sourceLockFile, "utf8"),
    ) as Record<string, unknown>;
  } catch (error) {
    console.error(
      `Error: Could not read required source lock ${policy.sourceLockFile}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return false;
  }
  if (
    lock.version !== 1 ||
    typeof lock.sha256 !== "string" ||
    !lock.snapshot ||
    typeof lock.snapshot !== "object"
  ) {
    console.error(
      `Error: Source lock ${policy.sourceLockFile} is invalid.`,
    );
    return false;
  }
  const registry = await readSourceRegistry();
  const snapshot = JSON.stringify({
    version: registry.version,
    sources: registry.sources.map((source) => ({
      name: source.name,
      publisher: source.publisher,
      sourceUrl: source.sourceUrl,
      sha256: source.sha256,
      signed: source.signed,
    })),
  });
  const sha256 = createHash("sha256").update(snapshot).digest("hex");
  if (lock.sha256 !== sha256) {
    console.error(
      `Error: Source registry differs from required lock ${policy.sourceLockFile}.`,
    );
    return false;
  }
  return true;
}

function isValidProjectName(projectName: string): boolean {
  const trimmed = projectName.trim();
  return (
    trimmed.length >= 1 &&
    trimmed.length <= 214 &&
    !/[\u0000-\u001f\u007f]/.test(trimmed)
  );
}

function toPackageName(projectName: string, fallback = "my-blog"): string {
  const name = projectName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 214)
    .replace(/[._-]+$/g, "");
  return name || fallback;
}
