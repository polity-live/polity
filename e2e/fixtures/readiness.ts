import { expect, type Page } from '@playwright/test';

const DEFAULT_APP_READY_TIMEOUT_MS = 90_000;

export async function waitForAppReady(page: Page, timeout = DEFAULT_APP_READY_TIMEOUT_MS) {
  const marker = page.getByTestId('app-readiness');
  await expect(marker).toHaveAttribute('data-app-state', 'ready', { timeout });
  await expect(marker).toHaveAttribute('data-auth-state', 'authenticated', {
    timeout,
  });
  await expect(marker).toHaveAttribute('data-data-state', 'hydrated', {
    timeout,
  });
  await expect(marker).toHaveAttribute('data-zero-connection', 'connected', {
    timeout,
  });
}

/** Delay one Zero subscription while the rest of the app continues to load. */
export async function holdZeroSubscription(page: Page, queryName: string) {
  const pending: (() => void)[] = [];
  let holding = true;
  await page.routeWebSocket(/\/sync\/v\d+\/connect(?:\?|$)/, socket => {
    const server = socket.connectToServer();
    socket.onMessage(message => {
      if (!holding || typeof message !== 'string' || !message.includes(queryName)) {
        server.send(message);
        return;
      }

      const [type, body] = JSON.parse(message) as [
        string,
        { desiredQueriesPatch?: { op: string; name?: string }[] },
      ];
      const patches = body.desiredQueriesPatch;
      if ((type !== 'changeDesiredQueries' && type !== 'initConnection') || !patches) {
        server.send(message);
        return;
      }

      const matches = (patch: (typeof patches)[number]) =>
        patch.op === 'put' && patch.name === queryName;
      const delayed = patches.filter(matches);
      if (delayed.length === 0) {
        server.send(message);
        return;
      }
      pending.push(() =>
        server.send(JSON.stringify(['changeDesiredQueries', { desiredQueriesPatch: delayed }]))
      );
      const ready = patches.filter(patch => !matches(patch));
      if (type === 'initConnection' || ready.length > 0) {
        server.send(JSON.stringify([type, { ...body, desiredQueriesPatch: ready }]));
      }
    });
  });

  return {
    pending: () => pending.length,
    release() {
      holding = false;
      for (const forward of pending.splice(0)) forward();
    },
  };
}
