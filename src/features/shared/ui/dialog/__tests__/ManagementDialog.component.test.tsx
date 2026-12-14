/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ManagementDialogBody,
  ManagementDialogContent,
  ManagementDialogFooter,
  ManagementDialogHeader,
} from '../ManagementDialog';
import { Dialog, DialogDescription, DialogTitle } from '@/features/shared/ui/ui/dialog';

afterEach(cleanup);

describe('management dialogs', () => {
  it('keeps a structured header, scrollable content, and sticky footer', () => {
    render(
      <Dialog open>
        <ManagementDialogContent>
          <ManagementDialogHeader>
            <DialogTitle>Manage members</DialogTitle>
            <DialogDescription>Choose the relevant settings.</DialogDescription>
          </ManagementDialogHeader>
          <ManagementDialogBody>Dialog body</ManagementDialogBody>
          <ManagementDialogFooter>Dialog actions</ManagementDialogFooter>
        </ManagementDialogContent>
      </Dialog>
    );

    const content = screen.getByRole('dialog');
    expect(content.getAttribute('data-slot')).toBe('management-dialog-content');
    expect(screen.getByText('Dialog body').className).toContain('overflow-auto');
    expect(screen.getByText('Dialog actions').className).toContain('shrink-0');
  });
});
