export function normalizeCsvHeaders(headers: readonly string[]): string[] {
  const names = headers.map((header, index) => header.trim() || `Column ${index + 1}`);
  const reservedNames = new Set(names);
  const nextSuffix = new Map<string, number>();

  return names.map(name => {
    let suffix = nextSuffix.get(name);
    if (suffix === undefined) {
      nextSuffix.set(name, 1);
      return name;
    }

    while (reservedNames.has(`${name}_${suffix}`)) suffix += 1;
    nextSuffix.set(name, suffix + 1);
    return `${name}_${suffix}`;
  });
}
