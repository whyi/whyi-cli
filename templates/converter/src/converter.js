export function toUpper(value = "") {
  return String(value).toUpperCase();
}

console.log(toUpper(process.argv[2] ?? "hello"));
