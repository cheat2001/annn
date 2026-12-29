import { beforeEach, expect, test, vi } from 'vitest';
import { DEFAULTS } from '@/stores/settings';

const version = { version: '9.0.0', notes: 'New' };

/** Each test is a new start of the app. */
async function start() {
  vi.resetModules();
  const fresh = await import('./updates');
  const { platform } = await import('@/services/platform');
  const { useSettings } = await import('@/stores/settings');
  return { updates: fresh.useUpdates, platform, settings: useSettings };
}

beforeEach(() => vi.restoreAllMocks());

test('does not look for versions unless asked to', async () => {
  expect(DEFAULTS.updates.auto).toBeNull();
  for (const auto of [null, false]) {
    const { updates, platform, settings } = await start();
    const find = vi.spyOn(platform, 'findUpdate').mockResolvedValue(version);
    settings.setState({ updates: { auto } });
    await updates.getState().checkQuietly();
    expect(find).not.toHaveBeenCalled();
  }
});

test('looks once, and says nothing about being offline', async () => {
  const { updates, platform, settings } = await start();
  const find = vi.spyOn(platform, 'findUpdate').mockRejectedValue(new Error('offline'));
  settings.setState({ updates: { auto: true } });
  await updates.getState().checkQuietly();
  await updates.getState().checkQuietly();
  expect(find).toHaveBeenCalledTimes(1);
  expect(updates.getState()).toMatchObject({ error: null, found: undefined });
});

test('can try again after an update failed', async () => {
  const { updates, platform } = await start();
  vi.spyOn(platform, 'installUpdate').mockRejectedValue({
    kind: 'updateRefused',
    message: 'bad signature',
  });
  await updates.getState().install();
  expect(updates.getState()).toMatchObject({ doing: 'nothing' });
  expect(updates.getState().error?.kind).toBe('updateRefused');
});
