import * as React from 'react';

import type { TImageElement } from 'platejs';
import type { PlateElementProps } from 'platejs/react';

import { useDraggable } from '@platejs/dnd';
import { Image, ImagePlugin, openImagePreview, useMediaState } from '@platejs/media/react';
import { ResizableProvider, useResizableValue } from '@platejs/resizable';
import { Maximize } from 'lucide-react';
import { PlateElement, withHOC } from 'platejs/react';

import { cn } from '@/features/shared/utils/utils.ts';

import { Caption, CaptionTextarea } from './caption.tsx';
import { MediaToolbar } from './media-toolbar.tsx';
import { mediaResizeHandleVariants, Resizable, ResizeHandle } from '@/features/shared/ui/rich-text';
import { translate as translateText } from '@/features/shared/hooks/use-translation';

export const ImageElement = withHOC(
  ResizableProvider,
  function ImageElement(props: PlateElementProps<TImageElement>) {
    const { align = 'center', focused, readOnly, selected } = useMediaState();
    const width = useResizableValue('width');

    const { isDragging, handleRef } = useDraggable({
      element: props.element,
    });

    return (
      <MediaToolbar plugin={ImagePlugin}>
        <PlateElement {...props} className="py-2.5">
          <figure className="group relative m-0" contentEditable={false}>
            <Resizable
              align={align}
              className="relative"
              options={{
                align,
                readOnly,
              }}
            >
              <ResizeHandle
                className={mediaResizeHandleVariants({ direction: 'left' })}
                options={{ direction: 'left' }}
              />
              <Image
                ref={handleRef}
                className={cn(
                  'block w-full max-w-full cursor-pointer object-cover px-0',
                  'rounded-sm',
                  focused && selected && 'ring-ring ring-2 ring-offset-2',
                  isDragging && 'opacity-50'
                )}
                alt={(props.attributes as Record<string, string>).alt}
              />
              <ResizeHandle
                className={mediaResizeHandleVariants({
                  direction: 'right',
                })}
                options={{ direction: 'right' }}
              />
              <button
                type="button"
                className="absolute top-2 right-2 grid size-11 place-items-center rounded-md bg-black/70 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                aria-label={translateText('plateJs.media.openImagePreview')}
                data-action-id="shared.plate-image.preview.open"
                onClick={() => openImagePreview(props.editor, props.element)}
              >
                <Maximize className="size-4" aria-hidden="true" />
              </button>
            </Resizable>

            <Caption style={{ width }} align={align}>
              <CaptionTextarea
                readOnly={readOnly}
                onFocus={e => {
                  e.preventDefault();
                }}
                placeholder={translateText('generated.inline.1149_write_a_caption_2f0f0557')}
              />
            </Caption>
          </figure>

          {props.children}
        </PlateElement>
      </MediaToolbar>
    );
  }
);
