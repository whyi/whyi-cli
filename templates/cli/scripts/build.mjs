import { chmod, mkdir, copyFile } from "node:fs/promises";

await mkdir("dist", { recursive: true });
await copyFile("src/cli.mjs", "dist/cli.mjs");
await chmod("dist/cli.mjs", 0o755);
