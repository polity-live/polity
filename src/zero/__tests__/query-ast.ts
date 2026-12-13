// Zero may reorder boolean branches without changing the query. Keep every
// other array ordered, including orderBy, correlation keys and literal values.
export function canonicalQueryAst(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalQueryAst);
  if (value === null || typeof value !== 'object') return value;

  const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  const result = Object.fromEntries(entries.map(([key, child]) => [key, canonicalQueryAst(child)]));
  if ((result.type === 'and' || result.type === 'or') && Array.isArray(result.conditions)) {
    result.conditions = result.conditions
      .map(condition => ({ condition, key: JSON.stringify(condition) }))
      .sort((left, right) => left.key.localeCompare(right.key))
      .map(({ condition }) => condition);
  }
  return result;
}
