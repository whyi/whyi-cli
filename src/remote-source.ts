import { createHash, createPublicKey, verify as verifySignature } from "node:crypto";
import { readFile } from "node:fs/promises";

export interface RemoteSourceResult {
  url: string;
  sha256: string;
  bytes: number;
  contentType: string | null;
  bodyText: string;
}

export class RemoteSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RemoteSourceError";
  }
}

export async function verifyRemoteSource(
  sourceUrl: string,
  expectedSha256: string,
  timeoutMs = 5000,
): Promise<RemoteSourceResult> {
  let url: URL;
  try {
    url = new URL(sourceUrl);
  } catch {
    throw new RemoteSourceError("Source URL must be a valid absolute URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new RemoteSourceError("Remote source URLs must use HTTPS and cannot contain credentials.");
  }
  if (!/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    throw new RemoteSourceError("SHA-256 digest must be exactly 64 hexadecimal characters.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "error",
      signal: controller.signal,
      headers: { accept: "application/json, text/plain;q=0.8" },
    });
  } catch (error) {
    throw new RemoteSourceError(
      `Could not retrieve remote source: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new RemoteSourceError(
      `Remote source returned HTTP ${response.status} ${response.statusText}.`,
    );
  }

  const bytes = await response.arrayBuffer();
  const sha256 = createHash("sha256").update(Buffer.from(bytes)).digest("hex");
  if (sha256.toLowerCase() !== expectedSha256.toLowerCase()) {
    throw new RemoteSourceError(
      `SHA-256 mismatch: expected ${expectedSha256.toLowerCase()} but received ${sha256}.`,
    );
  }

  return {
    url: url.toString(),
    sha256,
    bytes: bytes.byteLength,
    contentType: response.headers.get("content-type"),
    bodyText: new TextDecoder().decode(bytes),
  };
}

export async function verifyRemoteProvenance(
  manifestPath: string,
  timeoutMs = 5000,
): Promise<RemoteSourceResult & { publisher: string; cliMajor: number; signed: boolean }> {
  let contents: string;
  try {
    contents = await readFile(manifestPath, "utf8");
  } catch (error) {
    throw new RemoteSourceError(
      `Could not read provenance manifest: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch (error) {
    throw new RemoteSourceError(
      `Invalid provenance manifest JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new RemoteSourceError("Provenance manifest must be a JSON object.");
  }
  const manifest = parsed as Record<string, unknown>;
  if (manifest.version !== 1) {
    throw new RemoteSourceError(
      `Unsupported provenance manifest version ${String(manifest.version)}.`,
    );
  }
  if (typeof manifest.sourceUrl !== "string" || !manifest.sourceUrl) {
    throw new RemoteSourceError('Provenance field "sourceUrl" must be a non-empty HTTPS URL.');
  }
  if (typeof manifest.sha256 !== "string") {
    throw new RemoteSourceError('Provenance field "sha256" must be a string.');
  }
  if (typeof manifest.publisher !== "string" || !manifest.publisher.trim()) {
    throw new RemoteSourceError('Provenance field "publisher" must be a non-empty string.');
  }
  if (
    !manifest.compatibility ||
    typeof manifest.compatibility !== "object" ||
    Array.isArray(manifest.compatibility) ||
    typeof (manifest.compatibility as Record<string, unknown>).cliMajor !== "number"
  ) {
    throw new RemoteSourceError(
      'Provenance field "compatibility.cliMajor" must be a number.',
    );
  }

  const compatibility = manifest.compatibility as Record<string, unknown>;
  if (compatibility.cliMajor !== 0) {
    throw new RemoteSourceError(
      `Provenance compatibility.cliMajor ${String(compatibility.cliMajor)} is not supported by this CLI major.`,
    );
  }

  const result = await verifyRemoteSource(
    manifest.sourceUrl as string,
    manifest.sha256 as string,
    timeoutMs,
  );

  let signed = false;
  if (manifest.signature !== undefined) {
    if (
      !manifest.signature ||
      typeof manifest.signature !== "object" ||
      Array.isArray(manifest.signature)
    ) {
      throw new RemoteSourceError("Provenance signature must be a JSON object.");
    }
    const signature = manifest.signature as Record<string, unknown>;
    if (
      signature.algorithm !== "ed25519" ||
      typeof signature.publicKeyPem !== "string" ||
      typeof signature.signatureBase64 !== "string"
    ) {
      throw new RemoteSourceError(
        "Provenance signature must use algorithm ed25519 with publicKeyPem and signatureBase64.",
      );
    }

    const payload = JSON.stringify({
      version: manifest.version,
      sourceUrl: manifest.sourceUrl,
      sha256: manifest.sha256,
      publisher: manifest.publisher,
      compatibility,
    });
    let publicKey;
    let signatureBytes;
    try {
      publicKey = createPublicKey(signature.publicKeyPem);
      signatureBytes = Buffer.from(signature.signatureBase64, "base64");
    } catch (error) {
      throw new RemoteSourceError(
        `Invalid Ed25519 provenance key or signature: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!verifySignature(null, Buffer.from(payload, "utf8"), publicKey, signatureBytes)) {
      throw new RemoteSourceError("Ed25519 provenance signature verification failed.");
    }
    signed = true;
  }

  return {
    ...result,
    publisher: (manifest.publisher as string).trim(),
    cliMajor: compatibility.cliMajor as number,
    signed,
  };
}
