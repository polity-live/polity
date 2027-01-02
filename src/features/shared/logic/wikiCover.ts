const covers = ['assembly', 'budget', 'canal', 'courtyard', 'garden'] as const;

export function wikiCover(id: string) {
  let index = 0;
  for (const char of id) index = (index * 31 + char.charCodeAt(0)) >>> 0;
  return '/demo/covers/' + covers[index % covers.length] + '.svg';
}
