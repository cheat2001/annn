import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel, writePdf } from './fixtures.mjs';
import { Reader } from './reader.mjs';

const NOVEL = 'The Lamp by the River';
const reader = new Reader();
const { file, choose, click, sees, wait, inChapter } = reader;

/** The words under each highlight drawn on the open chapter. */
const drawn = () =>
  reader.browser.execute(() => {
    const view = document.querySelector('foliate-view');
    const [{ overlayer }] = view.renderer.getContents();
    return overlayer.element.querySelectorAll('g').length;
  });

before(() => {
  writeNovel(file('novel.epub'));
  writePdf(file('atlas.pdf'), { title: 'A Small Atlas', pages: 12 });
});
afterEach(reader.quit);
after(reader.cleanUp);

test('keeps highlights, notes and bookmarks across a restart', async () => {
  let browser = await reader.start();
  await reader.addFirstBooks('novel.epub', 'atlas.pdf');
  await reader.openBook(NOVEL);
  await reader.select('Only the heron saw the boat leave.');
  await click('button[aria-label="Highlight in green"]');
  await wait(async () => (await drawn()) === 1, 'the highlight was not drawn');

  await reader.select('A green door stood open.');
  await click('button[aria-label="Add a note"]');
  const note = browser.$('textarea[aria-label="Note"]');
  await note.waitForExist();
  await note.setValue('Whose door?');
  await browser.keys('Escape');
  await wait(async () => (await drawn()) === 2, 'the second highlight was not drawn');

  await browser.keys('b');
  await sees('button[aria-label="Remove bookmark"]');
  browser = await reader.restart();
  await reader.openBook(NOVEL);
  await wait(async () => (await drawn()) === 2, 'the highlights did not come back');
  await sees('button[aria-label="Remove bookmark"]');
  await browser.keys('n');
  await sees('aside');
  assert.equal((await browser.$$('aside li')).length, 3);
  assert.match(await reader.text('aside'), /Whose door\?/);
});

test('highlights a PDF and finds the note from the notes screen', async () => {
  const browser = await reader.start();
  await reader.openBook('A Small Atlas');
  await reader.select(
    'Marker number 1 ends here.',
    '.pdf-page[data-page="1"] .textLayer',
  );
  await click('button[aria-label="Add a note"]');
  await browser.$('textarea[aria-label="Note"]').setValue('The first marker');
  await browser.keys('Escape');
  const marks = () =>
    browser.execute(
      () => document.querySelectorAll('.pdf-page[data-page="1"] [data-mark]').length,
    );
  await wait(async () => (await marks()) >= 1, 'the PDF highlight was not drawn');
  await browser.pause(700);
  await click('button[aria-label="Back to library"]');

  await click('button=Notes');
  await browser.$('input[type=search]').setValue('first marker');
  await wait(
    async () => (await browser.$$('main li')).length === 1,
    'the search did not narrow the notes',
  );
  await click('main li > button');
  await sees('input[aria-label="Position in book"]');
  await wait(async () => (await marks()) >= 1, 'the note did not open its page');
});

test('a changed book moves highlights with their words and never guesses', async () => {
  // A new edition: more text at the start, and one highlighted sentence gone.
  writeNovel(file('novel.epub'), {
    preface: '<p>A preface that was not here before.</p>'.repeat(3),
    cut: '<p>A green door stood open.</p>',
  });
  const browser = await reader.start();
  await reader.openBook(NOVEL);
  await browser.keys('n');
  await sees('aside');
  await wait(
    async () => /can’t be found/.test(await reader.text('aside')),
    'the lost passage was not reported',
  );
  assert.match(await reader.text('aside'), /Whose door\?/);
  await wait(async () => (await drawn()) === 1, 'exactly one highlight should be drawn');

  // The bookmark comes first in reading order, then the highlight.
  await click('aside li:nth-child(2) > button');
  const box = await browser.execute(() => {
    const view = document.querySelector('foliate-view');
    const [{ overlayer, doc }] = view.renderer.getContents();
    const mark = overlayer.element.querySelector('g rect').getBoundingClientRect();
    const words = [...doc.querySelectorAll('p')]
      .find((p) => p.textContent.startsWith('Only the heron'))
      .getBoundingClientRect();
    const frame = doc.defaultView.frameElement.getBoundingClientRect();
    return Math.abs(mark.top - (words.top + frame.top));
  });
  assert.ok(box < 12, `the highlight is ${box}px away from its words`);
  assert.ok(await inChapter((doc) => doc.body.textContent.includes('A preface')));
});

test('exports notes, and restores a backup into an empty library', async () => {
  await reader.start();
  await click('button=Settings');
  choose('notes.md');
  await click('button=Export notes as Markdown');
  await reader.reads('Notes exported');
  const markdown = readFileSync(file('notes.md'), 'utf8');
  assert.match(markdown, /## The Lamp by the River/);
  assert.match(markdown, /> Only the heron saw the boat leave\./);

  await click('button=Check library data');
  await reader.reads('is healthy');
  choose('mine.annnbackup');
  await click('button=Back up library');
  await reader.reads('Backup saved');
  await reader.quit();

  await reader.start('other-computer');
  await click('button=Open my library');
  await click('button=Settings');
  await click('button=Restore from backup');
  await click('button=Choose backup');
  await sees(`button[aria-label^="Read ${NOVEL}"]`);
});
