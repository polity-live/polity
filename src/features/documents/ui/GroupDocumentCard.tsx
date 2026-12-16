import { useCollectionPresentation } from '@/features/shared/ui/collections/CollectionScope';
import { EntityListRow } from '@/features/shared/ui/collections/EntityListRow';
/**
 * Group Document Card Component
 *
 * Displays a single document card with metadata.
 */

import { Card, CardHeader, CardTitle, CardDescription } from '@/features/shared/ui/ui/card';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink.tsx';
import { FileText, Calendar } from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation';

interface GroupDocumentCardProps {
  document: {
    id: string;
    title?: string | null;
    created_at: number;
    updated_at: number;
    collaborators?: readonly {
      id: string;
      user?: { id: string } | null;
    }[];
  };
  href?: string;
}

export function GroupDocumentCard({ document, href }: GroupDocumentCardProps) {
  const { t, language } = useTranslation();
  const compact = useCollectionPresentation()?.view === 'compact';
  const collaboratorCount = document.collaborators?.length || 0;
  const updatedDate = new Date(document.updated_at || document.created_at).toLocaleDateString(
    language === 'de' ? 'de-DE' : 'en-US',
    { year: 'numeric', month: 'short', day: 'numeric' }
  );
  const updatedLabel = t('features.documents.card.updated', { date: updatedDate });
  const collaboratorLabel = t('features.documents.card.collaborators', {
    count: collaboratorCount,
  });
  if (compact)
    return (
      <EntityListRow
        type="document"
        title={document.title ?? ''}
        href={href}
        summary={updatedLabel}
        metadata={collaboratorLabel}
      />
    );
  const content = (
    <>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {document.title}
            </CardTitle>
          </div>
        </div>
        <CardDescription className="mt-2 flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Calendar className="h-3 w-3" />
            <span>{updatedLabel}</span>
          </div>
          {collaboratorCount > 0 && (
            <div className="text-muted-foreground text-xs">{collaboratorLabel}</div>
          )}
        </CardDescription>
      </CardHeader>
    </>
  );

  if (href) {
    return (
      <Card asChild interactive="shadow">
        <SmartLink
          data-action-id="documents.card.open"
          href={href}
          className="block cursor-pointer"
        >
          {content}
        </SmartLink>
      </Card>
    );
  }

  return <Card interactive="shadow">{content}</Card>;
}
