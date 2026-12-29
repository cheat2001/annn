import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel, writePdf } from './fixtures.mjs';
import { Reader } from './reader.mjs';

const NOVEL = 'The Lamp by the River';
const reader = new Reader();
const { file, click, sees, wait, reads } = reader;

/** WebKitGTK cannot speak, so on Linux ANNN has to say so. */
const silent = process.platform === 'linux';

before(() => {
  writeNovel(file('novel.epub'));
  writePdf(file('paper.pdf'), { title: 'Paper Boats', pages: 2 });
});
afterEach(reader.quit);
after(reader.cleanUp);

/** Real voices, without the noise. Keeps a list of what was said. */
const hush = () =>
  reader.browser.execute(() => {
    const speak = SpeechSynthesis.prototype.speak;
    window.said = [];
    window.failures = [];
    SpeechSynthesis.prototype.speak = function (utterance) {
      utterance.volume = 0;
      utterance.addEventListener('error', ({ error }) => window.failures.push(error));
      window.said.push([utterance.text, utterance.voice?.name, utterance.rate]);
      speak.call(this, utterance);
    };
  });
const said = () => reader.browser.execute(() => window.said);
/**
 * Whether the system's voice failed, as it does on a Windows computer without a sound device.
 * ANNN then has to say so and stop. Nothing more can be tested there.
 */
async function voiceFails(context) {
  const { browser } = reader;
  await wait(
    () => browser.execute(() => window.said.length >= 2 || window.failures.length > 0),
    'nothing was said',
  );
  const failures = await browser.execute(() => window.failures.join());
  if (process.platform !== 'win32' || failures !== 'synthesis-failed') return false;
  await reads('The voice stopped working');
  assert.equal(await browser.$('button[aria-label="Pause"]').isExisting(), false);
  context.skip('this computer cannot produce speech');
  return true;
}
/** The words marked on the page of an EPUB. */
const marked = (name) =>
  reader.inChapter(
    `(doc) => [...(doc.defaultView.CSS.highlights.get('${name}') ?? [])].map(String).join()`,
  );
const place = () =>
  reader.browser.execute(
    () => document.querySelector('footer input[type=range]').ariaValueText,
  );
const stopped = () =>
  wait(
    async () => !(await reader.browser.$('button[aria-label="Pause"]').isExisting()),
    'it did not stop by itself',
  );

test('reads a chapter aloud, follows it on the page, and stops', async (context) => {
  const browser = await reader.start();
  await reader.addFirstBooks('novel.epub', 'paper.pdf');
  await reader.openBook(NOVEL);
  if (silent) {
    await browser.keys('p');
    return reads('Reading aloud does not work on this system yet');
  }
  await hush();
  await browser.keys('p');
  if (await voiceFails(context)) return;
  await sees('button[aria-label="Pause"]');
  await wait(async () => (await said()).length >= 3, 'it did not go on by itself').catch(
    async (error) => {
      error.message += `\nSpeech failed with: ${await reader.browser.execute(() => window.failures.join())}`;
      throw error;
    },
  );
  assert.equal((await said())[0][0], 'Evening');
  assert.equal((await said())[1][0], 'Only the heron saw the boat leave.');
  await wait(async () => (await marked('annn-word')) !== '', 'no word was marked');

  await browser.keys('p');
  await sees('button[aria-label="Play"]');
  const before = (await said()).length;
  await browser.pause(1200);
  assert.equal((await said()).length, before, 'it went on while paused');

  // Move far enough to need another page, then listen from there.
  const start = await place();
  for (let i = 0; i < 25; i++) await click('button[aria-label="Next sentence"]');
  await wait(async () => (await place()) !== start, 'the page did not follow');
  await reader.pick('2×');
  await click('button[aria-label="Play"]');
  await wait(async () => (await said()).length > before, 'it did not go on');
  await wait(
    async () => (await marked('annn-spoken')) === (await said()).at(-1)[0],
    'the sentence being said was not marked',
  );
  assert.equal((await said()).at(-1)[2], 2);

  await click('button[aria-label="Stop reading aloud"]');
  await wait(async () => (await marked('annn-spoken')) === '', 'the mark stayed');
  await stopped();
});

test('reads a selection, and explains a missing voice', { skip: silent }, async () => {
  const browser = await reader.start();
  await reader.openBook(NOVEL);
  await hush();
  await reader.select('heron');
  await click('button[aria-label="Read this aloud"]');
  await wait(async () => (await said()).length === 1, 'nothing was said');
  await stopped();
  assert.equal((await said()).length, 1);
  assert.equal((await said())[0][0], 'heron');

  const khmer = await browser.execute(() =>
    speechSynthesis.getVoices().some(({ lang }) => lang.startsWith('km')),
  );
  if (khmer) return;
  await browser.keys('c');
  await click('button=ព្រឹក');
  await browser.keys('Escape');
  await reader.select('សៀវភៅ');
  await click('button[aria-label="Read this aloud"]');
  await reads('no Khmer voice');
});

test('reads a PDF from one page to the next', { skip: silent }, async (context) => {
  const browser = await reader.start();
  await reader.openBook('Paper Boats');
  await hush();
  await browser.keys('p');
  if (await voiceFails(context)) return;
  await sees('.pdf-page[data-page="1"] .pdf-marks > div:first-child');
  assert.match((await said())[0][0], /^Page 1 of the atlas/);
  await click('button[aria-label="Pause"]');

  const words = () =>
    browser.execute(() =>
      [...document.querySelectorAll('.pdf-page:has(.pdf-marks > div)')].map(
        (page) => page.dataset.page,
      ),
    );
  // Skipping past the last sentence of a page leaves the next one to be found.
  while ((await words())[0] === '1') {
    const before = (await said()).length;
    await click('button[aria-label="Next sentence"]');
    await click('button[aria-label="Play"]');
    await wait(async () => (await said()).length > before, 'it did not go on');
    await click('button[aria-label="Pause"]');
  }
  assert.deepEqual(await words(), ['2']);
  assert.match((await said()).at(-1)[0], /^Page 2 of the atlas/);

  for (let i = 0; i < 40; i++) await click('button[aria-label="Next sentence"]');
  await click('button[aria-label="Play"]');
  await stopped();
  assert.deepEqual(await words(), []);
});

test('shows reading history, and forgets it when asked', async () => {
  // Its own library, because the tests before it count as reading.
  const browser = await reader.start('history');
  await reader.addFirstBooks('novel.epub');
  await click('button=History');
  await reads('Time you spend reading will show up here');
  await browser.execute(async () => {
    const { invoke } = window.__TAURI_INTERNALS__;
    for (const ago of [0, 1, 2]) {
      const date = new Date();
      date.setDate(date.getDate() - ago);
      // Swedish writes dates as YYYY-MM-DD.
      const day = date.toLocaleDateString('sv');
      const id = await invoke('start_session', { bookId: 1, day });
      await invoke('extend_session', { id, seconds: 1200 * (ago + 1) });
    }
  });
  await click('button=Library');
  await click('button=History');
  await reads('You’ve read 3 days in a row.');
  await reads('2 h');
  await click('button=Delete reading history');
  await click('button=Delete history');
  await reads('Time you spend reading will show up here');
});
