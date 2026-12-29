import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { platform, PlatformError } from '@/services/platform';
import { useNavigation } from '@/stores/navigation';
import { usePreferences } from '@/stores/preferences';
import { App } from './App';

async function start() {
  await usePreferences.getState().load();
  render(<App />);
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  usePreferences.setState({ preferences: null, loadError: null, saveError: null });
  useNavigation.setState({ view: 'library' });
});

test('a new reader is welcomed once, then goes straight to the library', async () => {
  await start();
  await userEvent.click(screen.getByRole('button', { name: 'Open my library' }));
  expect(await screen.findByRole('heading', { name: 'No books yet' })).toBeVisible();
  expect(await platform.getPreferences()).toMatchObject({ welcomed: true });
});

test('choosing a theme applies and saves it', async () => {
  await platform.updatePreferences({ welcomed: true });
  await start();
  await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(await platform.getPreferences()).toMatchObject({ theme: 'dark' });
});

test('a failed save says so and keeps showing the saved theme', async () => {
  await platform.updatePreferences({ welcomed: true, theme: 'light' });
  await start();
  vi.spyOn(platform, 'updatePreferences').mockRejectedValue(
    new PlatformError('io', 'disk full'),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('wasn’t saved');
  expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
});

test('a database that cannot open is explained and can be retried', async () => {
  vi.spyOn(platform, 'getPreferences').mockRejectedValueOnce(
    new PlatformError('databaseTooNew', 'database is version 9'),
  );
  await start();
  expect(screen.getByRole('alert')).toHaveTextContent('newer version of ANNN');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: 'Open my library' })).toBeVisible();
});
