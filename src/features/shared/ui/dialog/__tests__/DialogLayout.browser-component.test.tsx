import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { Button } from '@/features/shared/ui/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/features/shared/ui/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { OverlayPortalBoundary } from '@/features/shared/ui/ui/overlay-portal-boundary';
import {
  ManagementDialogBody,
  ManagementDialogContent,
  ManagementDialogFooter,
  ManagementDialogHeader,
} from '../ManagementDialog';

afterEach(() => {
  cleanup();
  document.documentElement.style.removeProperty('font-size');
});

function expectReachable(element: HTMLElement) {
  const { top, bottom, left, right } = element.getBoundingClientRect();
  expect(top).toBeGreaterThanOrEqual(0);
  expect(bottom).toBeLessThanOrEqual(innerHeight);
  expect(left).toBeGreaterThanOrEqual(0);
  expect(right).toBeLessThanOrEqual(innerWidth);
  expect(element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))).toBe(
    true
  );
}

it('keeps form actions reachable while the management body scrolls', async () => {
  await page.viewport(600, 340);
  const onSave = vi.fn();
  render(
    <Dialog open>
      <ManagementDialogContent>
        <ManagementDialogHeader>
          <DialogTitle>Manage records</DialogTitle>
          <DialogDescription>Edit the listed records.</DialogDescription>
        </ManagementDialogHeader>
        <ManagementDialogBody>
          <form
            id="records"
            aria-label="Records"
            onSubmit={event => {
              event.preventDefault();
              onSave();
            }}
          >
            {Array.from({ length: 20 }, (_, index) => (
              <label className="block p-3" key={index}>
                Record {index + 1}
                <input type="text" />
              </label>
            ))}
          </form>
        </ManagementDialogBody>
        <ManagementDialogFooter>
          <Button type="button">Cancel</Button>
          <Button form="records" type="submit">
            Save records
          </Button>
        </ManagementDialogFooter>
      </ManagementDialogContent>
    </Dialog>
  );
  const title = screen.getByRole('heading', { name: 'Manage records' });
  const cancel = screen.getByRole('button', { name: 'Cancel' });
  const save = screen.getByRole('button', { name: 'Save records' });
  const close = document.querySelector<HTMLElement>('[data-slot="dialog-close"]')!;
  const body = document.querySelector<HTMLElement>('[data-slot="management-dialog-body"]')!;
  await waitFor(() => {
    expectReachable(title);
    expectReachable(close);
    expectReachable(cancel);
    expectReachable(save);
  });
  const saveTop = save.getBoundingClientRect().top;
  body.scrollTop = body.scrollHeight;
  expect(body.scrollTop).toBeGreaterThan(0);
  expectReachable(screen.getByRole('textbox', { name: 'Record 20' }));
  expect(save.getBoundingClientRect().top).toBe(saveTop);
  await page.getByRole('button', { name: 'Save records' }).click();
  expect(onSave).toHaveBeenCalledOnce();
});

it('scrolls the whole management dialog when large text leaves too little room for the body', async () => {
  await page.viewport(375, 245);
  document.documentElement.style.fontSize = '200%';
  render(
    <Dialog open>
      <ManagementDialogContent>
        <ManagementDialogHeader>
          <DialogTitle>Manage records</DialogTitle>
          <DialogDescription>
            Review all selected records before applying the changes.
          </DialogDescription>
        </ManagementDialogHeader>
        <ManagementDialogBody>
          <div className="h-72" />
          <Button>Last record</Button>
        </ManagementDialogBody>
        <ManagementDialogFooter>
          <Button>Cancel</Button>
          <Button>Save records</Button>
        </ManagementDialogFooter>
      </ManagementDialogContent>
    </Dialog>
  );
  const dialog = screen.getByRole('dialog');
  await waitFor(() => expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight));
  for (const name of ['Last record', 'Cancel', 'Save records']) {
    const control = screen.getByRole('button', { name });
    control.scrollIntoView({ block: 'center' });
    expectReachable(control);
  }
  dialog.scrollTop = 0;
  expectReachable(dialog.querySelector<HTMLElement>('[data-slot="dialog-close"]')!);
});

function ContainedDialog() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setContainer} className="relative m-10 h-48 w-72" data-testid="boundary">
      {container && (
        <OverlayPortalBoundary container={container}>
          <Dialog open>
            <DialogContent>
              <DialogTitle>Contained panel</DialogTitle>
              <DialogDescription>Review a long panel inside a preview.</DialogDescription>
              <div className="h-72" />
              <Button>Last control</Button>
            </DialogContent>
          </Dialog>
        </OverlayPortalBoundary>
      )}
    </div>
  );
}

it('keeps a tall ordinary dialog inside its local overlay boundary', async () => {
  await page.viewport(600, 400);
  render(<ContainedDialog />);
  const dialog = screen.getByRole('dialog');
  const boundary = screen.getByTestId('boundary');
  const close = dialog.querySelector<HTMLElement>('[data-slot="dialog-close"]')!;
  await waitFor(() => {
    const bounds = dialog.getBoundingClientRect();
    const limit = boundary.getBoundingClientRect();
    expect(bounds.top).toBeGreaterThan(limit.top);
    expect(bounds.bottom).toBeLessThan(limit.bottom);
    expect(bounds.left).toBeGreaterThan(limit.left);
    expect(bounds.right).toBeLessThan(limit.right);
  });
  const last = screen.getByRole('button', { name: 'Last control' });
  dialog.scrollTop = dialog.scrollHeight;
  expectReachable(last);
  dialog.scrollTop = 0;
  expectReachable(close);
});

it('lets enlarged confirmation text and both actions be reached in a short viewport', async () => {
  await page.viewport(375, 300);
  document.documentElement.style.fontSize = '200%';
  render(
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogTitle>Remove records</AlertDialogTitle>
        <AlertDialogDescription>
          {'Review the selected records and verify the removal before continuing. '.repeat(8)}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <AlertDialogAction>Confirm removal</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  const dialog = screen.getByRole('alertdialog');
  await waitFor(() => expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight));
  for (const name of ['Go back', 'Confirm removal']) {
    const button = screen.getByRole('button', { name });
    button.scrollIntoView({ block: 'nearest' });
    expectReachable(button);
  }
  const title = screen.getByRole('heading', { name: 'Remove records' });
  title.scrollIntoView({ block: 'start' });
  expectReachable(title);
});
