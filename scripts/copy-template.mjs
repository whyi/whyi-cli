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
  path.join(repositoryDirectory, "templates", "resume"),
  path.join(destinationDirectory, "resume"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "portfolio"),
  path.join(destinationDirectory, "portfolio"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "landing"),
  path.join(destinationDirectory, "landing"),
  { recursive: true },
);
await cp(
  path.join(repositoryDirectory, "templates", "contact"),
  path.join(destinationDirectory, "contact"),
  { recursive: true },
);
await chmod(path.join(repositoryDirectory, "dist", "index.js"), 0o755);
