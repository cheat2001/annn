import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, afterEach, before, test } from 'node:test';
import { writeHostile, writeNovel, writePdf } from './fixtures.mjs';
import { Reader } from './reader.mjs';

const reader = new Reader();
const { file, choose, text, wait, inChapter } = reader;
const openBook = (title) => reader.openBook(title);
const requests = [];
const server = createServer((request, response) => {
  requests.push(request.url);
  response.end();
});
// Even a connection that asks for nothing tells a server that the book was opened.
let connections = 0;
server.on('connection', () => connections++);
let browser;

async function start() {
  browser = await reader.start();
}

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  writeNovel(file('novel.epub'));
  writeHostile(file('hostile.epub'), `http://127.0.0.1:${server.address().port}`);
  writePdf(file('atlas.pdf'), { title: 'A Small Atlas', pages: 60 });
  writeFileSync(file('notes.epub'), 'not a book at all');
});
afterEach(reader.quit);
after(() => {
  server.close();
  reader.cleanUp();
});

test('imports books and explains the ones it cannot read', async () => {
  choose('novel.epub', 'hostile.epub', 'atlas.pdf', 'notes.epub');
  await start();
  await browser.$('button=Open my library').click();
  await browser.$('button=Add books').click();
  await browser.$('p=3 added, 1 couldn’t be added').waitForExist({ timeout: 15_000 });
  assert.match(await text('[role=status] ul'), /notes\.epub[\s\S]*isn’t an EPUB or PDF/);
  // The PDF's title and cover are read after the import.
  await browser
    .$('button[aria-label^="Read A Small Atlas"] img')
    .waitForExist({ timeout: 15_000 });
});

test('reads an EPUB and returns to the same place after a restart', async () => {
  await start();
  await openBook('The Lamp by the River');
  await browser.$('button[aria-label="Contents"]').click();
  await browser.$('aside').$('button=Night').click();
  await wait(
    async () =>
      (await inChapter((doc) => doc.querySelector('h1').textContent)) === 'Night',
    'the second chapter did not open',
  );
  await browser.keys('Escape');
  for (let i = 0; i < 3; i++) {
    await browser.$('button[aria-label="Next page"]').click();
    await browser.pause(250);
  }
  const place = () => browser.$('footer input').getValue();
  const saved = await place();
  assert.ok(Number(saved) > 0.3, `expected to be in chapter two, not at ${saved}`);
  await browser.$('button[aria-label="Back to library"]').click();
  await browser.$('button=Continue reading').waitForExist();
  await reader.quit();

  await start();
  await openBook('The Lamp by the River');
  assert.ok(Math.abs(Number(await place()) - Number(saved)) < 0.01);
});

test('applies text settings and finds text in an EPUB', async () => {
  await start();
  await openBook('The Lamp by the River');
  const size = () => inChapter((doc) => getComputedStyle(doc.documentElement).fontSize);
  assert.equal(await size(), '19px');
  await browser.keys('+');
  await wait(async () => (await size()) === '20px', 'the text did not grow');
  const font = await inChapter(
    (doc) => getComputedStyle(doc.querySelector('p')).fontFamily,
  );
  assert.match(font, /Literata/);

  await browser.keys('/');
  await browser.$('input[type=search]').setValue('serendipity3');
  await browser.$('p=1 match').waitForExist({ timeout: 15_000 });
  await browser.$('aside li button').click();
  await wait(
    async () => (await inChapter((doc) => doc.querySelector('h1').textContent)) === 'ព្រឹក',
    'the search result did not open',
  );
});

test('the page and its text change color together', async () => {
  await start();
  await openBook('The Lamp by the River');
  await browser.$('button[aria-label="Text and page"]').click();
  await browser.$('aside').$('label*=Night').click();
  // The reader's own page color, whatever the app's theme is.
  const paper = () =>
    browser.execute(
      () =>
        getComputedStyle(document.querySelector('main').parentElement).backgroundColor,
    );
  await wait(
    async () => (await paper()) === 'rgb(17, 22, 20)',
    'the paper did not change',
  );
  const ink = await inChapter((doc) => getComputedStyle(doc.querySelector('p')).color);
  assert.equal(ink, 'rgb(198, 205, 196)');
  await browser.$('aside').$('label*=Match theme').click();
  await browser.pause(700);
});

test('opens near the same part when a new file no longer has the saved place', async () => {
  const text = 'footer input[type=range]';
  const position = () => browser.$(text).getValue().then(Number);
  browser = await reader.start('edited');
  writeNovel(file('edited.epub'));
  await reader.addFirstBooks('edited.epub');
  await reader.openBook('The Lamp by the River');
  await browser.execute((selector) => {
    const slider = document.querySelector(selector);
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    set.call(slider, 0.8);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
  await reader.wait(async () => (await position()) > 0.7, 'it did not go there');
  await browser.keys('ArrowRight');
  await browser.pause(1200);

  // Every paragraph is now shorter than the place that was saved inside one.
  writeNovel(file('edited.epub'), { words: 2 });
  browser = await reader.restart('edited');
  await reader.openBook('The Lamp by the River');
  assert.ok((await position()) > 0.4, `opened at ${await position()}`);
  await browser.pause(1200);

  // And now its whole chapter is gone.
  writeNovel(file('edited.epub'), { chapters: 1 });
  browser = await reader.restart('edited');
  await reader.openBook('The Lamp by the River');
  assert.ok((await position()) > 0.4, `opened at ${await position()}`);
  assert.match(await reader.inChapter('(doc) => doc.body.textContent'), /heron/);
});

test('a hostile EPUB can neither run scripts nor reach the network', async () => {
  await start();
  await openBook('Hostile');
  await wait(
    () => inChapter((doc) => doc.body.textContent.includes('Visible text')),
    'the hostile book did not open',
  );
  await browser.pause(500);
  assert.equal(connections, 0, 'opening the book reached the server');
  await inChapter((doc) => {
    doc.querySelector('#js').click();
    doc.querySelector('#submit').click();
    return true;
  });
  await browser.pause(500);
  assert.equal(connections, 0, 'clicking in the book reached the server');
  await browser.$('button[aria-label="Contents"]').click();
  await browser.$('aside').$('button=Redirect').click();
  await wait(
    () => inChapter((doc) => doc.body.textContent.includes('Still here')),
    'the redirecting chapter did not open',
  );
  await browser.pause(700);
  assert.deepEqual(await browser.execute(() => window.__hostile ?? []), []);
  assert.deepEqual(requests, []);
  assert.equal(connections, 0, 'the redirect reached the server');
});

test('reads, searches and navigates a PDF', async () => {
  await start();
  await openBook('A Small Atlas');
  const pageText = () => text('footer span:last-of-type');
  const drawn = (number) =>
    browser.execute(
      (page) =>
        document.querySelector(`.pdf-page[data-page="${page}"] .textLayer span`)
          ?.textContent ?? '',
      number,
    );
  await wait(async () => (await drawn(1)).includes('Page 1 '), 'page 1 was not drawn');
  assert.match(await pageText(), /Page 1 of 60/);
  const ink = await browser.execute(() => {
    const canvas = document.querySelector('.pdf-page canvas');
    const { data } = canvas
      .getContext('2d')
      .getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 100 && data[i + 3] > 0) dark++;
    return dark;
  });
  assert.ok(ink > 1000, `expected text on the page, found ${ink} dark pixels`);

  await browser.keys('/');
  await browser.$('input[type=search]').setValue('marker number 47');
  await browser.$('p=1 match').waitForExist({ timeout: 15_000 });
  await browser.$('aside li button').click();
  await wait(async () => (await drawn(47)) !== '', 'page 47 was not drawn');
  await wait(
    () =>
      browser.execute(() => {
        const mark = document.querySelector('.pdf-page[data-page="47"] .pdf-marks div');
        const box = mark?.getBoundingClientRect();
        return Boolean(box && box.top > 0 && box.bottom < innerHeight);
      }),
    'the match was not marked and in view',
  );
  // However far it goes, only a few pages are kept.
  const kept = await browser.execute(() => document.querySelectorAll('.pdf-page').length);
  assert.ok(kept <= 6, `${kept} pages are still in memory`);

  await browser.keys('Escape');
  await browser.$('button[aria-label="Back to library"]').click();
  await openBook('A Small Atlas');
  await wait(
    async () => /Page 4[67] /.test(await pageText()),
    'the page was not remembered',
  );
});

test('lights the page, keeps a preset and remembers it after a restart', async () => {
  await start();
  await openBook('The Lamp by the River');
  const glow = () =>
    browser.execute(
      () => document.querySelector('main ~ [data-light]')?.style.background ?? '',
    );
  assert.equal(await glow(), '');
  await browser.keys('l');
  await wait(async () => (await glow()).includes('radial-gradient'), 'no light appeared');

  await browser.$('button[aria-label="Reading light"]').click();
  await browser.$('button[aria-label="Bottom left"]').click();
  await wait(
    async () => (await glow()).match(/radial-gradient/g)?.length === 2,
    'the second light did not appear',
  );
  await browser.$('input[aria-label="Preset name"]').setValue('My corner');
  await browser.$('button=Save as preset').click();
  await browser.$('span=My corner').waitForExist();
  const before = await glow();
  // Settings are saved shortly after the last change.
  await browser.pause(700);
  await reader.quit();

  await start();
  await openBook('The Lamp by the River');
  await wait(async () => (await glow()) === before, 'the light was not remembered');
  // The light must never get between the reader and the page.
  const blocked = await browser.execute(() => {
    const { innerWidth: w, innerHeight: h } = window;
    return Boolean(document.elementFromPoint(w / 2, h / 2)?.closest('[data-light]'));
  });
  assert.equal(blocked, false);
  await browser.keys('l');
  await wait(async () => (await glow()) === '', 'the light did not turn off');
  await browser.pause(700);
});

test('moves the reading ruler and runs the focus timer', async () => {
  await start();
  await openBook('The Lamp by the River');
  const height = () =>
    browser.execute(() =>
      parseFloat(document.querySelector('[data-guide]')?.style.getPropertyValue('--y')),
    );
  await browser.keys('r');
  await browser.$('[data-guide="ruler"]').waitForExist();
  await browser.keys('ArrowDown');
  const first = await height();
  await browser.keys('ArrowDown');
  assert.ok((await height()) > first, 'the ruler did not move down');
  await browser.keys('r');
  await browser.$('[data-guide]').waitForExist({ reverse: true });

  await browser.keys('o');
  await browser.$('button=Start timer').click();
  const timer = await browser.$('[role=timer]');
  await timer.waitForExist();
  assert.match(await timer.getText(), /^2[45]:\d\d$/);
  await browser.$('button=Stop timer').click();
  await timer.waitForExist({ reverse: true });
  await browser.keys('Escape');

  await browser.keys('h');
  await wait(
    () => browser.execute(() => document.querySelector('header').inert),
    'the controls did not hide',
  );
});
