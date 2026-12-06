export function processJob(job) {
  return { processed: true, job };
}

console.log(JSON.stringify(processJob(process.argv[2] ?? "demo")));
