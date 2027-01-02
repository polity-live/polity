export const operationSections = ['todo', 'links', 'payments', 'documents', 'datasets'] as const;
export type OperationSection = (typeof operationSections)[number];

export function legacyOperationSection(hash: string) {
  const name = hash.replace(/^#/, '');
  return name === 'todos' ? 'todo' : operationSections.find(section => section === name);
}
