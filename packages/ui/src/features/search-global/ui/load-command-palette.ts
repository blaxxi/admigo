export function loadCommandPalette() {
  return import("./command-palette").then((module) => module.CommandPalette);
}
