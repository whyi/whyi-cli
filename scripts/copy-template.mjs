import { chmod, cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const destinationDirectory = path.join(repositoryDirectory, "dist", "templates");

await rm(destinationDirectory, { recursive: true, force: true });
await mkdir(destinationDirectory, { recursive: true });
await cp(
  path.join(repositoryDirectory, "templates", "blog"),
  path.join(destinationDirectory, "blog"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "static"),
  path.join(destinationDirectory, "static"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "api"),
  path.join(destinationDirectory, "api"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "web"),
  path.join(destinationDirectory, "web"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "docs"),
  path.join(destinationDirectory, "docs"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "cli"),
  path.join(destinationDirectory, "cli"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "library"),
  path.join(destinationDirectory, "library"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "worker"),
  path.join(destinationDirectory, "worker"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "script"),
  path.join(destinationDirectory, "script"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "batch"),
  path.join(destinationDirectory, "batch"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "converter"),
  path.join(destinationDirectory, "converter"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "generator"),
  path.join(destinationDirectory, "generator"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "processor"),
  path.join(destinationDirectory, "processor"),
  { recursive: true },
);
await chmod(path.join(repositoryDirectory, "dist", "index.js"), 0o755);
