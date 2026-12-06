export function processText(value = "") {
  return String(value).trim();
}

console.log(processText(process.argv[2]));
