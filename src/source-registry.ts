import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { verifyRemoteProvenance } from "./remote-source.js";

export interface RemoteSourceRegistryEntry {
  name: string;
  recipeName?: string;
  sourceUrl: string;
  sha256: string;
  publisher: string;
  signed: boolean;
  manifestPath?: string;
}

export interface RemoteSourceRegistry {
  version: 1;
  sources: RemoteSourceRegistryEntry[];
}

export class SourceRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceRegistryError";
  }
}

export function sourceRegistryPath(cwd = process.cwd()): string {
  return path.join(cwd, ".whyi", "sources.json");
}

export async function readSourceRegistry(
  cwd = process.cwd(),
): Promise<RemoteSourceRegistry> {
  const filePath = sourceRegistryPath(cwd);
  try {
    const contents = await readFile(filePath, "utf8");
    const parsed = JSON.parse(contents) as unknown;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new SourceRegistryError(
        `Source registry at ${filePath} must be a JSON object.`,
      );
    }
    const registry = parsed as Record<string, unknown>;
    if (registry.version !== 1 || !Array.isArray(registry.sources)) {
      throw new SourceRegistryError(
        `Source registry at ${filePath} must use version 1 and contain a sources array.`,
      );
    }

    const sources: RemoteSourceRegistryEntry[] = [];
    for (const entry of registry.sources as unknown[]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw new SourceRegistryError(
          `Source registry at ${filePath} contains an invalid entry.`,
        );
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
          `Source registry at ${filePath} contains incomplete metadata.`,
        );
      }
      const url = new URL(value.sourceUrl);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password
      ) {
        throw new SourceRegistryError(
          `Source registry at ${filePath} contains a non-HTTPS source.`,
        );
      }
      sources.push({
        name: value.name,
        recipeName:
          typeof value.recipeName === "string"
            ? value.recipeName
            : undefined,
        sourceUrl: value.sourceUrl,
        sha256: value.sha256,
        publisher: value.publisher,
        signed: value.signed,
        manifestPath:
          typeof value.manifestPath === "string"
            ? value.manifestPath
            : undefined,
      });
    }
    return { version: 1, sources };
  } catch (error) {
    if (isFileSystemError(error) && error.code === "ENOENT") {
      return { version: 1, sources: [] };
    }
    if (error instanceof SourceRegistryError) {
      throw error;
    }
    throw new SourceRegistryError(
      `Could not read source registry at ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function addSourceRegistryEntry(
  entry: RemoteSourceRegistryEntry,
  cwd = process.cwd(),
): Promise<void> {
  if (!/^[a-f0-9]{64}$/i.test(entry.sha256)) {
    throw new SourceRegistryError(
      "Source SHA-256 digest must be exactly 64 hexadecimal characters.",
    );
  }
  let url: URL;
  try {
    url = new URL(entry.sourceUrl);
  } catch {
    throw new SourceRegistryError("Source URL must be a valid absolute URL.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password
  ) {
    throw new SourceRegistryError(
      "Source URL must use HTTPS and cannot contain credentials.",
    );
  }
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(entry.name)) {
    throw new SourceRegistryError(
      "Source name must contain only lowercase letters, digits, and hyphens.",
    );
  }
  const registry = await readSourceRegistry(cwd);
  if (registry.sources.some((source) => source.name === entry.name)) {
    throw new SourceRegistryError(
      `Source name "${entry.name}" is already registered.`,
    );
  }
  registry.sources.push(entry);

  const targetDirectory = path.join(cwd, ".whyi");
  await mkdir(targetDirectory, { recursive: true });
  await writeFile(
    path.join(targetDirectory, "sources.json"),
    `${JSON.stringify(registry, null, 2)}\n`,
    { encoding: "utf8", flag: "w" },
  );
}

export interface SourceRefreshResult {
  name: string;
  status: "unchanged" | "changed" | "missing-manifest";
  previousSha256: string;
  currentSha256?: string;
}

export async function refreshSourceRegistry(
  cwd = process.cwd(),
): Promise<SourceRefreshResult[]> {
  const registry = await readSourceRegistry(cwd);
  const results: SourceRefreshResult[] = [];
  for (const source of registry.sources) {
    if (!source.manifestPath) {
      results.push({
        name: source.name,
        status: "missing-manifest",
        previousSha256: source.sha256,
      });
      continue;
    }
    let manifestPath = source.manifestPath;
    if (!path.isAbsolute(manifestPath)) {
      manifestPath = path.resolve(cwd, manifestPath);
    }
    try {
      const result = await verifyRemoteProvenance(manifestPath);
      results.push({
        name: source.name,
        status:
          result.sha256.toLowerCase() === source.sha256.toLowerCase()
            ? "unchanged"
            : "changed",
        previousSha256: source.sha256,
        currentSha256: result.sha256,
      });
    } catch {
      results.push({
        name: source.name,
        status: "missing-manifest",
        previousSha256: source.sha256,
      });
    }
  }
  return results;
}

export async function removeSourceRegistryEntry(
  name: string,
  cwd = process.cwd(),
): Promise<boolean> {
  const registry = await readSourceRegistry(cwd);
  const next = registry.sources.filter((source) => source.name !== name);
  if (next.length === registry.sources.length) {
    return false;
  }
  if (next.length === 0) {
    await rm(sourceRegistryPath(cwd), { force: true });
  } else {
    await writeFile(
      sourceRegistryPath(cwd),
      `${JSON.stringify({ version: 1, sources: next }, null, 2)}\n`,
      { encoding: "utf8", flag: "w" },
    );
  }
  return true;
}

function isFileSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}
