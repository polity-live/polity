import { expect, it } from 'vitest';
import { EditorKit } from '../editor-kit';

it('initializes the editor kit when it is loaded before the chart dialog', () => {
  expect(EditorKit.map(plugin => plugin.key)).toContain('data_view');
});
