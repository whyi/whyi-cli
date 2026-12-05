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
  teamPolicy: TeamPolicy | null;
}

export interface TeamPolicy {
  approvedTemplates?: string[];
  targetDirectoryRoot?: string;
  requireSignedRemoteSources?: boolean;
  sourceLockFile?: string;
  sourceBundleFile?: string;
  auditBundleFile?: string;
  requireSignedAuditBundles?: boolean;
  auditPublicKeyPemFile?: string;
  auditKeyringFile?: string;
  auditChainFile?: string;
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
  let teamPolicy: TeamPolicy | null = null;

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
  teamPolicy = await mergeConfigFile(teamConfigPath, "team", cwd, result, sources);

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

  return { config: result, sources, teamPolicy };
}

async function mergeConfigFile(
  filePath: string,
  kind: Exclude<ConfigSource["kind"], "built-in">,
  baseDirectory: string,
  result: WhyiConfig,
  sources: EffectiveConfig["sources"],
): Promise<TeamPolicy | null> {
  let contents: string;
  try {
    contents = await readFile(filePath, "utf8");
  } catch (error) {
    if (isFileSystemError(error) && error.code === "ENOENT") {
      return null;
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
    "policy",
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

  let policy: TeamPolicy | null = null;
  if (kind === "team" && object.policy !== undefined) {
    if (
      !object.policy ||
      typeof object.policy !== "object" ||
      Array.isArray(object.policy)
    ) {
      throw new ConfigError(
        `Configuration field "policy" at ${filePath} must be a JSON object.`,
        filePath,
      );
    }
    const policyObject = object.policy as Record<string, unknown>;
    const allowedPolicyKeys = new Set([
      "approvedTemplates",
      "targetDirectoryRoot",
      "requireSignedRemoteSources",
      "sourceLockFile",
      "sourceBundleFile",
      "auditBundleFile",
      "requireSignedAuditBundles",
      "auditPublicKeyPemFile",
      "auditKeyringFile",
      "auditChainFile",
    ]);
    const unknownPolicyKey = Object.keys(policyObject).find(
      (key) => !allowedPolicyKeys.has(key),
    );
    if (unknownPolicyKey) {
      throw new ConfigError(
        `Unknown configuration key "policy.${unknownPolicyKey}" at ${filePath}.`,
        filePath,
      );
    }

    if (policyObject.approvedTemplates !== undefined) {
      if (
        !Array.isArray(policyObject.approvedTemplates) ||
        policyObject.approvedTemplates.length === 0 ||
        !policyObject.approvedTemplates.every(
          (value) =>
            typeof value === "string" &&
            /^[a-z][a-z0-9-]{0,63}$/.test(value),
        )
      ) {
        throw new ConfigError(
          `Configuration field "policy.approvedTemplates" at ${filePath} must be a non-empty array of template names.`,
          filePath,
        );
      }
    }
    if (
      policyObject.targetDirectoryRoot !== undefined &&
      (
        typeof policyObject.targetDirectoryRoot !== "string" ||
        policyObject.targetDirectoryRoot.trim() === ""
      )
    ) {
      throw new ConfigError(
        `Configuration field "policy.targetDirectoryRoot" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    if (
      policyObject.requireSignedRemoteSources !== undefined &&
      typeof policyObject.requireSignedRemoteSources !== "boolean"
    ) {
      throw new ConfigError(
        `Configuration field "policy.requireSignedRemoteSources" at ${filePath} must be a boolean.`,
        filePath,
      );
    }
    if (
      policyObject.sourceLockFile !== undefined &&
      (
        typeof policyObject.sourceLockFile !== "string" ||
        policyObject.sourceLockFile.trim() === ""
      )
    ) {
      throw new ConfigError(
        `Configuration field "policy.sourceLockFile" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    if (
      policyObject.sourceBundleFile !== undefined &&
      (
        typeof policyObject.sourceBundleFile !== "string" ||
        policyObject.sourceBundleFile.trim() === ""
      )
    ) {
      throw new ConfigError(
        `Configuration field "policy.sourceBundleFile" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    if (
      policyObject.auditBundleFile !== undefined &&
      (
        typeof policyObject.auditBundleFile !== "string" ||
        policyObject.auditBundleFile.trim() === ""
      )
    ) {
      throw new ConfigError(
        `Configuration field "policy.auditBundleFile" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    if (
      policyObject.requireSignedAuditBundles !== undefined &&
      typeof policyObject.requireSignedAuditBundles !== "boolean"
    ) {
      throw new ConfigError(
        `Configuration field "policy.requireSignedAuditBundles" at ${filePath} must be a boolean.`,
        filePath,
      );
    }
    if (
      policyObject.auditPublicKeyPemFile !== undefined &&
      (
        typeof policyObject.auditPublicKeyPemFile !== "string" ||
        policyObject.auditPublicKeyPemFile.trim() === ""
      )
    ) {
      throw new ConfigError(
        `Configuration field "policy.auditPublicKeyPemFile" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    if (
      policyObject.auditKeyringFile !== undefined &&
      (
        typeof policyObject.auditKeyringFile !== "string" ||
        policyObject.auditKeyringFile.trim() === ""
      )
    ) {
      throw new ConfigError(
        `Configuration field "policy.auditKeyringFile" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }
    if (
      policyObject.auditChainFile !== undefined &&
      (
        typeof policyObject.auditChainFile !== "string" ||
        policyObject.auditChainFile.trim() === ""
      )
    ) {
      throw new ConfigError(
        `Configuration field "policy.auditChainFile" at ${filePath} must be a non-empty string.`,
        filePath,
      );
    }

    policy = {
      approvedTemplates:
        policyObject.approvedTemplates as string[] | undefined,
      targetDirectoryRoot:
        policyObject.targetDirectoryRoot !== undefined
          ? path.resolve(
              baseDirectory,
              policyObject.targetDirectoryRoot as string,
            )
          : undefined,
      requireSignedRemoteSources:
        policyObject.requireSignedRemoteSources as boolean | undefined,
      sourceLockFile:
        policyObject.sourceLockFile !== undefined
          ? path.resolve(baseDirectory, policyObject.sourceLockFile as string)
          : undefined,
      sourceBundleFile:
        policyObject.sourceBundleFile !== undefined
          ? path.resolve(baseDirectory, policyObject.sourceBundleFile as string)
          : undefined,
      auditBundleFile:
        policyObject.auditBundleFile !== undefined
          ? path.resolve(baseDirectory, policyObject.auditBundleFile as string)
          : undefined,
      requireSignedAuditBundles:
        policyObject.requireSignedAuditBundles as boolean | undefined,
      auditPublicKeyPemFile:
        policyObject.auditPublicKeyPemFile !== undefined
          ? path.resolve(baseDirectory, policyObject.auditPublicKeyPemFile as string)
          : undefined,
      auditKeyringFile:
        policyObject.auditKeyringFile !== undefined
          ? path.resolve(baseDirectory, policyObject.auditKeyringFile as string)
          : undefined,
      auditChainFile:
        policyObject.auditChainFile !== undefined
          ? path.resolve(baseDirectory, policyObject.auditChainFile as string)
          : undefined,
    };
  }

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
  return policy;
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
