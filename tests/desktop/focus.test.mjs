import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel } from './fixtures.mjs';
import { Reader } from './reader.mjs';

const NOVEL = 'The Lamp by the River';
const reader = new Reader();
const { file, click, sees, wait, reads } = reader;

before(() => writeNovel(file('novel.epub')));
afterEach(reader.quit);
after(reader.cleanUp);

const header = () =>
  reader.browser.execute(() => {
    const element = document.querySelector('header');
    return !element.inert && getComputedStyle(element).opacity === '1';
  });
const wax = () =>
  reader.browser.execute(() =>
    Number(document.querySelector('[data-wax]')?.getAttribute('data-wax') ?? -1),
  );
/** Moves the clock, because a test cannot sit through a whole candle. */
const later = (minutes) =>
  reader.browser.execute((added) => {
    const now = Date.now;
    Date.now = () => now() + added * 60_000;
  }, minutes);
const filling = () =>
  reader.browser.execute(() =>
    window.__TAURI_INTERNALS__.invoke('plugin:window|is_fullscreen', { label: 'main' }),
  );

test('one key leaves only the book, and Escape brings everything back', async () => {
  const browser = await reader.start('deep');
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  await browser.keys('o');
  await click('label*=Fill the whole screen');
  await browser.keys('Escape');

  await browser.keys('z');
  await reads('Press Esc to leave Deep Focus');
  await sees('[data-desk]');
  await wait(async () => !(await header()), 'the controls stayed');
  const tall = await wax();
  assert.ok(tall > 50, `the candle began at ${tall}`);
  // Nothing else may come onto the screen.
  await browser.keys('c');
  assert.equal(await browser.$('aside').isExisting(), false);

  await later(13);
  await wait(
    async () => (await wax()) < tall * 0.6,
    'the candle did not burn down',
    9000,
  );
  await later(13);
  await browser.$('[data-thing="flame"]').waitForExist({ reverse: true, timeout: 9000 });
  // The end waits for the page to be turned.
  assert.equal(await browser.$('p*=Your candle burned').isExisting(), false);
  await browser.keys('ArrowRight');
  await reads('Your candle burned for 25 minutes');

  await browser.keys('Escape');
  await browser.$('[data-desk]').waitForExist({ reverse: true });
  await wait(header, 'the controls did not come back');
  assert.equal(await browser.$('[data-light]').isExisting(), false);
});

test('fills the screen, and a tap shows the way out', async () => {
  const browser = await reader.start('deep');
  await reader.openBook(NOVEL);
  await browser.keys('o');
  await click('label*=Fill the whole screen');
  await click('button=Light the candle');
  await wait(filling, 'the window did not fill the screen');
  // Tapping the book, as a reader without a keyboard would.
  await reader.inChapter(`(doc) => { doc.body.click(); return true; }`);
  await click('button=Leave Deep Focus');
  await wait(async () => !(await filling()), 'the window stayed large');
  await wait(header, 'the controls did not come back');
});

test('keeps a few buttons, and the others in a menu', async () => {
  const browser = await reader.start('more');
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  assert.equal(await browser.$$('header button').length, 7);
  // The menu lies over an open panel, and a click beside it closes only the menu.
  await browser.keys('c');
  await sees('aside');
  await click('button[aria-label="More"]');
  const covered = await browser.execute(() =>
    [...document.querySelectorAll('[role=group][aria-label="More"] button')]
      .filter((button) => {
        const { left, top, width, height } = button.getBoundingClientRect();
        return !button.contains(
          document.elementFromPoint(left + width / 2, top + height / 2),
        );
      })
      .map((button) => button.textContent),
  );
  assert.deepEqual(covered, []);
  await browser.execute(() => {
    const { left, bottom } = document.querySelector('aside').getBoundingClientRect();
    document.elementFromPoint(left + 20, bottom - 20).click();
  });
  await wait(
    () =>
      browser.execute(() => !document.querySelector('[role=group][aria-label="More"]')),
    'the menu did not close',
  );
  await sees('aside');
  await click('button[aria-label="More"]');
  await click('button*=Search');
  await sees('aside input');
  await browser.keys('Escape');
  await browser.keys('o');
  await click('label*=Search');
  await sees('header button[aria-label="Search in book"]');
});
