'use client';

import { BadgeControl } from '@/features/shared/ui/status';
/**
 * VersionComparisonView Component
 *
 * Displays a side-by-side comparison of the original version (when group
 * added their support) and the current version after changes were accepted.
 */

import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/features/shared/ui/ui/card';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { ScrollArea } from '@/features/shared/ui/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/features/shared/ui/ui/tabs';
import type { TElement } from 'platejs';
import { AlertTriangle, FileText, ArrowRight } from 'lucide-react';

interface ChangeRequest {
  id: string;
  title: string;
  description: string;
}

interface PlateNode extends TElement {
  text?: string;
}

type PlateContent = string | PlateNode | PlateContent[];

interface VersionComparisonViewProps {
  originalVersion: PlateContent;
  currentVersion: PlateContent;
  changeRequest?: ChangeRequest | null;
}

export function VersionComparisonView({
  originalVersion,
  currentVersion,
  changeRequest,
}: VersionComparisonViewProps) {
  const { t } = useTranslation();

  // Extract text from Plate.js document format
  const extractText = (content: PlateContent): string => {
    if (!content) return '';
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content.map(extractText).join('\n');
    }
    if (typeof content.text === 'string') return content.text;
    if (content.children) return extractText(content.children as PlateContent[]);
    return '';
  };

  const originalText = useMemo(() => extractText(originalVersion), [originalVersion]);
  const currentText = useMemo(() => extractText(currentVersion), [currentVersion]);

  // Simple diff highlighting - in production, use a proper diff library
  const hasChanges = originalText !== currentText;

  return (
    <Card surface="canvas" className="mt-4">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle size="sm" weight="medium">
            {t('features.amendments.supportConfirmation.comparison.title')}
          </CardTitle>
          {hasChanges && (
            <BadgeControl variant="secondary" className="flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" />
              {t('features.amendments.supportConfirmation.comparison.hasChanges')}
            </BadgeControl>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {changeRequest && (
          <div className="bg-muted mb-4 rounded-lg p-3">
            <div className="mb-1 flex items-center gap-2 text-sm font-medium">
              <FileText className="h-4 w-4" />
              {changeRequest.title}
            </div>
            <p className="text-muted-foreground text-sm">{changeRequest.description}</p>
          </div>
        )}

        <Tabs defaultValue="side-by-side" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger
              data-action-id="amendments.version-comparison.select.side-by-side"
              value="side-by-side"
            >
              {t('features.amendments.supportConfirmation.comparison.sideBySide')}
            </TabsTrigger>
            <TabsTrigger
              data-action-id="amendments.version-comparison.select.original"
              value="original"
            >
              {t('features.amendments.supportConfirmation.comparison.original')}
            </TabsTrigger>
            <TabsTrigger
              data-action-id="amendments.version-comparison.select.current"
              value="current"
            >
              {t('features.amendments.supportConfirmation.comparison.current')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="side-by-side">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
                  <BadgeControl variant="outline">
                    {t('features.amendments.supportConfirmation.comparison.originalLabel')}
                  </BadgeControl>
                </div>
                <ScrollArea className="h-64 w-full rounded-md border p-4">
                  <div className="font-mono text-sm whitespace-pre-wrap">
                    {originalText || (
                      <span className="text-muted-foreground italic">
                        {t('features.amendments.supportConfirmation.comparison.empty')}
                      </span>
                    )}
                  </div>
                </ScrollArea>
              </div>

              <div className="space-y-2">
                <div className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
                  <ArrowRight className="h-4 w-4" />
                  <BadgeControl variant="outline">
                    {t('features.amendments.supportConfirmation.comparison.currentLabel')}
                  </BadgeControl>
                </div>
                <ScrollArea className="h-64 w-full rounded-md border p-4">
                  <div className="font-mono text-sm whitespace-pre-wrap">
                    {currentText || (
                      <span className="text-muted-foreground italic">
                        {t('features.amendments.supportConfirmation.comparison.empty')}
                      </span>
                    )}
                  </div>
                </ScrollArea>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="original">
            <ScrollArea className="h-80 w-full rounded-md border p-4">
              <div className="font-mono text-sm whitespace-pre-wrap">
                {originalText || (
                  <span className="text-muted-foreground italic">
                    {t('features.amendments.supportConfirmation.comparison.empty')}
                  </span>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="current">
            <ScrollArea className="h-80 w-full rounded-md border p-4">
              <div className="font-mono text-sm whitespace-pre-wrap">
                {currentText || (
                  <span className="text-muted-foreground italic">
                    {t('features.amendments.supportConfirmation.comparison.empty')}
                  </span>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
