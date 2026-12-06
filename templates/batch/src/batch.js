export function runBatch(items = []) {
  return items.map((item) => String(item).trim()).filter(Boolean);
}

console.log(JSON.stringify(runBatch(process.argv.slice(2))));
