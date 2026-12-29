import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel } from './fixtures.mjs';
import { Reader } from './reader.mjs';

const NOVEL = 'The Lamp by the River';
const reader = new Reader();
const { file, choose, click, sees, wait, reads } = reader;

before(() => writeNovel(file('novel.epub')));
afterEach(reader.quit);
after(reader.cleanUp);

test('defines English and Khmer words offline and saves them', async () => {
  const browser = await reader.start();
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  await reader.select('lamp');
  await reads('artificial source of visible illumination');
  await reads('ចង្កៀង');
  await click('button[aria-label="Save lamp"]');
  await sees('button[aria-label="Saved lamp"]');
  await browser.keys('Escape');

  await reader.select('heron');
  await click('button[aria-label="Save heron"]');
  await sees('button[aria-label="Saved heron"]');
  await browser.keys('Escape');

  await browser.keys('c');
  await click('button=ព្រឹក');
  await browser.keys('Escape');
  await reader.select('សៀវភៅ');
  await reads('siəw phɨw');
  await reads('book');
  // A whole sentence is not a word, so the dictionary stays out of the way.
  await browser.keys('Escape');
  await reader.select('The lamp was still lit when she turned the page.');
  assert.equal(await browser.$('button*=Save').isExisting(), false);
});

test('reviews saved words and remembers when they are due', async () => {
  const browser = await reader.start();
  await click('button=Words');
  await click('button=Review 2 words');
  await click('button=Show answer');
  await browser.keys('4');
  await reads('Last word');
  await click('button=Show answer');
  await browser.keys('3');
  await reads('That’s all for now');
  await reader.restart();
  await click('button=Words');
  await wait(
    async () => (await reader.browser.$$('main li')).length === 2,
    'the words were not kept',
  );
  assert.equal(await reader.browser.$('button*=Review').isExisting(), false);

  choose('words.csv');
  await click('button=Export');
  await reads('Words exported');
  assert.match(
    readFileSync(file('words.csv'), 'utf8'),
    /"lamp","\(noun\) an artificial source.*[\s\S]*The Lamp by the River/,
  );
  await click('main li:nth-child(2) > button');
  await click('button=Open in book');
  await sees('input[aria-label="Position in book"]');
});
