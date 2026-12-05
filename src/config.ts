import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface WhyiConfig {
  defaultTemplate?: string;
  targetDirectory?: string;
}

export interface ConfigSource {
  kind: "built-in" | "user" | "team" | "local" | "environment";
  path?: string;
}

export interface EffectiveConfig {
  config: WhyiConfig;
  sources: Record<keyof WhyiConfig, ConfigSource>;
}

export async function loadEffectiveConfig(
  cwd = process.cwd(),
  environment: NodeJS.ProcessEnv = process.env,
): Promise<EffectiveConfig> {
  const result: WhyiConfig = {};
  const sources: EffectiveConfig["sources"] = {
    defaultTemplate: { kind: "built-in" },
    targetDirectory: { kind: "built-in" },
  };

  const userDirectory =
    environment.XDG_CONFIG_HOME ||
    path.join(os.homedir(), ".config");
  const userConfigPath = path.join(userDirectory, "whyi", "config.json");
  await mergeConfigFile(
    userConfigPath,
    "user",
    os.homedir(),
    result,
    sources,
  );

  const teamConfigPath = path.join(cwd, ".whyi", "team.json");
  await mergeConfigFile(teamConfigPath, "team", cwd, result, sources);

  const localConfigPath = path.join(cwd, ".whyi.json");
  await mergeConfigFile(localConfigPath, "local", cwd, result, sources);

  const environmentConfigPath =
    environment.WHYI_CONFIG_PATH || environment.WHYI_CONFIG;
  if (environmentConfigPath) {
    await mergeConfigFile(
      path.resolve(cwd, environmentConfigPath),
      "environment",
      path.dirname(path.resolve(cwd, environmentConfigPath)),
      result,
      sources,
    );
  }

  return { config: result, sources };
}

async function mergeConfigFile(
  filePath: string,
  kind: Exclude<ConfigSource["kind"], "built-in">,
  baseDirectory: string,
  result: WhyiConfig,
  sources: EffectiveConfig["sources"],
): Promise<void> {
  let contents: string;
  try {
    contents = await readFile(filePath, "utf8");
  } catch (error) {
    if (isFileSystemError(error) && error.code === "ENOENT") {
      return;
    }
    throw new ConfigError(
      `Unable to read configuration at ${filePath}: ${(error as Error).message}`,
      filePath,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch (error) {
    throw new ConfigError(
      `Invalid JSON in configuration at ${filePath}: ${(error as Error).message}`,
      filePath,
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ConfigError(
      `Configuration at ${filePath} must be a JSON object.`,
      filePath,
    );
  }

  const object = parsed as Record<string, unknown>;
  if (object.version !== undefined) {
    if (object.version !== 1) {
      throw new ConfigError(
        `Unsupported configuration version ${String(object.version)} at ${filePath}. Supported version is 1.`,
        filePath,
      );
    }
  }

  const allowedKeys = new Set([
    "version",
    "defaultTemplate",
    "template",
    "targetDirectory",
    "directory",
    "launch",
  ]);
  const unknownKeys = Object.keys(object).filter((key) => !allowedKeys.has(key));
  if (unknownKeys.length > 0) {
    throw new ConfigError(
      `Unknown configuration key "${unknownKeys[0]}" at ${filePath}.`,
      filePath,
    );
  }

  const launch =
    object.launch && typeof object.launch === "object" && !Array.isArray(object.launch)
      ? object.launch as Record<string, unknown>
      : undefined;
  if (object.launch !== undefined && !launch) {
    throw new ConfigError(
      `Configuration field "launch" at ${filePath} must be a JSON object.`,
      filePath,
    );
  }
  if (launch) {
    const allowedLaunchKeys = new Set([
      "defaultTemplate",
      "template",
      "targetDirectory",
      "directory",
    ]);
    const unknownLaunchKeys = Object.keys(launch).filter(
      (key) => !allowedLaunchKeys.has(key),
    );
    if (unknownLaunchKeys.length > 0) {
      throw new ConfigError(
        `Unknown configuration key "launch.${unknownLaunchKeys[0]}" at ${filePath}.`,
        filePath,
      );
    }
  }
  const defaultTemplate =
    object.defaultTemplate ?? object.template ?? launch?.defaultTemplate ?? launch?.template;
  const targetDirectory =
    object.targetDirectory ?? object.directory ?? launch?.targetDirectory ?? launch?.directory;

  if (defaultTemplate !== undefined) {
    if (typeof defaultTemplate !== "string" || defaultTemplate.trim() === "") {
      throw new ConfigError(
        `Configuration field "defaultTemplate" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    result.defaultTemplate = defaultTemplate.trim();
    sources.defaultTemplate = { kind, path: filePath };
  }

  if (targetDirectory !== undefined) {
    if (typeof targetDirectory !== "string" || targetDirectory.trim() === "") {
      throw new ConfigError(
        `Configuration field "targetDirectory" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    result.targetDirectory = path.resolve(
      baseDirectory,
      targetDirectory,
    );
    sources.targetDirectory = { kind, path: filePath };
  }
}

export class ConfigError extends Error {
  constructor(message: string, readonly filePath: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function isFileSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}
