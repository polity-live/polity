// Both collections only load project metadata. Derive a reusable decorative
// cover from the project ID, independent of title, search rank and viewport.
export function studioCover(id: string) {
  let value = 0;
  for (const char of id) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return { 'data-studio-tile': value % 4, 'data-studio-motif': (value >>> 10) % 4 };
}
