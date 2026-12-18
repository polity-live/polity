import { render, screen, waitFor } from '@testing-library/react';
import { createPlateEditor, Plate } from 'platejs/react';
import { expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { EditorKit } from '@/features/shared/ui/kit-platejs/editor-kit';
import { Editor, EditorContainer } from '../editor';
import i18n from '@/i18n/i18n';
import '@/styles.css';

vi.mock('@/providers/auth-provider', () => ({ useAuth: () => ({ session: null }) }));

it('converts the paragraphs in a quotation without changing adjacent blocks', async () => {
  await i18n.changeLanguage('en');
  const editor = createPlateEditor({
    plugins: EditorKit,
    value: [
      { id: 'neighbor', type: 'p', children: [{ text: 'The neighboring paragraph' }] },
      {
        id: 'target-quote',
        type: 'blockquote',
        children: [
          {
            id: 'first-quoted-paragraph',
            type: 'p',
            children: [{ text: 'Quoted text stays in place', bold: true }],
          },
          {
            id: 'second-quoted-paragraph',
            type: 'p',
            children: [{ text: 'Its second paragraph' }],
          },
        ],
      },
    ],
  });
  render(
    <Plate editor={editor}>
      <EditorContainer>
        <Editor />
      </EditorContainer>
    </Plate>
  );

  const quote = screen.getByText('Quoted text stays in place');
  await userEvent.click(quote, { button: 'right' });
  const turnInto = await screen.findByRole('menuitem', { name: /^Turn into$/ });
  turnInto.focus();
  await userEvent.keyboard('{ArrowRight}');
  const paragraph = await screen.findByRole('menuitem', { name: /^Paragraph$/ });
  paragraph.focus();
  await userEvent.keyboard('{Enter}');

  await waitFor(() => {
    expect(editor.children).toMatchObject([
      { id: 'neighbor', type: 'p', children: [{ text: 'The neighboring paragraph' }] },
      {
        id: 'first-quoted-paragraph',
        type: 'p',
        children: [{ text: 'Quoted text stays in place', bold: true }],
      },
      { id: 'second-quoted-paragraph', type: 'p', children: [{ text: 'Its second paragraph' }] },
    ]);
  });
});
