import { createHash } from "node:crypto";

export interface RemoteSourceResult {
  url: string;
  sha256: string;
  bytes: number;
  contentType: string | null;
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
  };
}
