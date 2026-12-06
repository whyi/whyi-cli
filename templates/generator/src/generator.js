export function generateFile(name = "output") {
  return `# ${name}\n`;
}

console.log(generateFile(process.argv[2] ?? "{{PROJECT_NAME}}"));
