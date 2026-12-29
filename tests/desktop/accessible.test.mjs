import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel, writePdf } from './fixtures.mjs';
import { Reader } from './reader.mjs';
import { Releases } from './updates.mjs';

const NOVEL = 'The Lamp by the River';
const axe = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const releases = await new Releases().open();
releases.publish({ version: '99.0.0', notes: 'New', signature: '', file: '' });
const reader = new Reader(releases.env({ public: '' }));
const { file, click, sees } = reader;

before(() => {
  writeNovel(file('novel.epub'));
  writePdf(file('atlas.pdf'), { title: 'A Small Atlas', pages: 12 });
});
afterEach(reader.quit);
after(() => {
  releases.close();
  reader.cleanUp();
});

const problems = [];

/** Checks what is on screen now. Contrast is measured on real, laid out text. */
async function check(screen) {
  const { browser } = reader;
  await browser.pause(350);
  if (!(await browser.execute(() => 'axe' in window))) await browser.execute(axe);
  await browser.execute(() => {
    window.audit = null;
    const rules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
    window.axe
      // A book's own markup is its author's, and is not ANNN's to change.
      .run({ exclude: ['foliate-view', '.pdf-scroller'] }, { runOnly: rules })
      .then(
        ({ violations }) =>
          (window.audit = violations.flatMap(({ id, nodes }) =>
            nodes.map(
              ({ html, any }) => `${id}: ${html.slice(0, 160)} ${any[0]?.message ?? ''}`,
            ),
          )),
        (error) => (window.audit = [String(error)]),
      );
  });
  await reader.wait(
    () => browser.execute(() => window.audit !== null),
    'axe did not end',
  );
  for (const found of await browser.execute(() => window.audit))
    problems.push(`${screen}: ${found}`);
}

for (const theme of ['Light', 'Dark']) {
  test(`has no detectable accessibility problems in the ${theme} theme`, async () => {
    problems.length = 0;
    const data = `data-${theme}`;
    const browser = await reader.start(data);
    await click(`label*=${theme}`);
    await check('welcome');
    await reader.addFirstBooks('novel.epub', 'atlas.pdf');
    await check('library');
    await click('button=Yes, look for them');
    await click('button=See what’s new');
    await check('update dialog');
    await click('button=Later');
    await click('button[aria-label="List"]');
    await check('library list');
    await click('button[aria-label="Covers"]');
    for (const name of ['Notes', 'Words', 'History', 'Settings']) {
      await click(`button=${name}`);
      await check(name);
    }
    await click('button=Add Claude');
    await check('provider dialog');
    // The driver's Escape reaches the page only, not the system's own dialog handling.
    await click('dialog button[aria-label="Close"]');
    await click('button=Licenses');
    await reader.reads('foliate-js: MIT');
    await click('dialog button[aria-label="Close"]');
    await click('button=Library');

    await reader.openBook(NOVEL);
    await check('reader');
    await click('button[aria-label="More"]');
    await check('more menu');
    await browser.keys('Escape');
    for (const [key, panel] of Object.entries({
      c: 'contents',
      '/': 'search',
      t: 'style',
      n: 'notes',
      a: 'assistant',
      L: 'light',
      o: 'focus',
    })) {
      await browser.keys(key);
      await check(panel);
      await browser.keys('Escape');
    }
    await browser.keys('?');
    await sees('dialog');
    await check('shortcuts');
    await click('dialog button[aria-label="Close"]');
    await browser.keys('d');
    await sees('[data-book]');
    await browser.keys('h');
    await check('book on a table');
    await browser.keys('L');
    await check('light with a table');
    await browser.keys('Escape');
    await browser.keys('d');
    await reader.select('heron');
    await check('selection menu');
    assert.deepEqual(problems, []);
  });
}
