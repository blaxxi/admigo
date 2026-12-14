const PATTERN_FLAGS = ["u", ""] as const;

function tryRegExp(pattern: string, flags: string): RegExp | undefined {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return undefined;
  }
}

export function compilePattern(pattern: string): RegExp | undefined {
  for (const flags of PATTERN_FLAGS) {
    const regex = tryRegExp(pattern, flags);
    if (regex !== undefined) return regex;
  }
  return undefined;
}
