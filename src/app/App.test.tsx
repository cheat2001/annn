import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { makeBook } from '@/test-books';
import { platform, type Book } from '@/services/platform';
import { useLibrary } from '@/stores/library';
import { useNavigation } from '@/stores/navigation';
import { usePreferences } from '@/stores/preferences';
import { App } from './App';

const preferences = { theme: 'light', welcomed: true, copyOnImport: false } as const;

function show(books: Book[], welcomed = true) {
  usePreferences.setState({ preferences: { ...preferences, welcomed } });
  vi.spyOn(platform, 'listBooks').mockResolvedValue(books);
  vi.spyOn(platform, 'onFileDrop').mockReturnValue(() => {});
  vi.spyOn(platform, 'listCollections').mockResolvedValue([]);
  render(<App />);
}

beforeEach(() => {
  vi.restoreAllMocks();
  useLibrary.setState(useLibrary.getInitialState());
  useNavigation.setState(useNavigation.getInitialState());
});

test('welcomes a new reader', () => {
  show([], false);
  expect(screen.getByRole('button', { name: 'Open my library' })).toBeVisible();
});

test('finds a book by its author', async () => {
  show([
    makeBook({ id: 1, title: 'Quiet Hours', author: 'M. Chenda' }),
    makeBook({ id: 2, title: 'The Clockmaker', author: 'E. Holt' }),
  ]);
  await screen.findByRole('button', { name: /^Read Quiet Hours/ });
  await userEvent.type(screen.getByRole('searchbox'), 'holt');
  expect(screen.queryByRole('button', { name: /^Read Quiet Hours/ })).toBeNull();
  expect(screen.getByRole('button', { name: /^Read The Clockmaker/ })).toBeVisible();
});

test('says what went wrong when a book cannot be opened, with a way back', async () => {
  show([makeBook({ id: 1, title: 'Quiet Hours' })]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(platform, 'openBook').mockRejectedValue({
    kind: 'fileMissing',
    message: 'gone',
  });
  await userEvent.click(await screen.findByRole('button', { name: /^Read Quiet Hours/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t be opened');
  const [, back] = screen.getAllByRole('button', { name: 'Back to library' });
  await userEvent.click(back!);
  expect(await screen.findByRole('heading', { name: 'Library' })).toBeVisible();
});
