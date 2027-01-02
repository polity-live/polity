import type { ReactNode } from 'react';

interface WikiHeaderProps {
  children: ReactNode;
  media?: ReactNode;
}

/** Only the identity shares a row with artwork. Counts and actions use the full width. */
export function WikiHeader({ children, media }: WikiHeaderProps) {
  return (
    <header data-wiki-banner>
      <div data-wiki-layout>
        <div data-wiki-summary>
          {media && <div data-wiki-art>{media}</div>}
          {children}
        </div>
      </div>
    </header>
  );
}
