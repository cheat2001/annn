import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel, writePdf } from './fixtures.mjs';
import { Reader } from './reader.mjs';

const NOVEL = 'The Lamp by the River';
const ATLAS = 'A Small Atlas';
const reader = new Reader();
const { file, click, sees, wait } = reader;

before(() => {
  writeNovel(file('novel.epub'));
  writePdf(file('atlas.pdf'), { title: ATLAS, pages: 12 });
});
afterEach(reader.quit);
after(reader.cleanUp);

/** Sends the events WebKit sends for two fingers. Real fingers need a person. */
const PINCH = `(target, x, y, scales) => {
  const send = (type, scale) => {
    const event = new target.ownerDocument.defaultView.Event(type, { bubbles: true, cancelable: true });
    target.dispatchEvent(Object.assign(event, { scale, clientX: x, clientY: y }));
  };
  send('gesturestart', 1);
  for (const scale of scales) send('gesturechange', scale);
  if (scales.end !== false) send('gestureend', scales.at(-1));
  return true;
}`;

const fontSize = () =>
  reader.inChapter(
    `(doc) => parseFloat(doc.defaultView.getComputedStyle(doc.documentElement).fontSize)`,
  );

test('pinching makes the text of an EPUB larger and smaller', async () => {
  const browser = await reader.start('pinch-epub');
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  assert.equal(await fontSize(), 19);
  await reader.inChapter(`(doc) => (${PINCH})(doc.body, 200, 200, [1.2, 1.5])`);
  await wait(async () => (await fontSize()) === 29, 'the text did not grow');
  await reader.inChapter(`(doc) => (${PINCH})(doc.body, 200, 200, [0.8, 0.5])`);
  await wait(async () => (await fontSize()) === 15, 'the text did not shrink');
  // The stretching during the pinch must not stay behind.
  assert.equal(
    await browser.execute(
      () => document.querySelector('foliate-view').parentElement.style.transform,
    ),
    '',
  );
});

test('pinching zooms a PDF around the fingers', async () => {
  const browser = await reader.start('pinch-pdf');
  await reader.addFirstBooks('atlas.pdf');
  await reader.openBook(ATLAS);
  await wait(
    () => browser.execute(() => document.querySelector('.pdf-page canvas') !== null),
    'no page was drawn',
  );
  /** Which part of which page lies under a point of the window. */
  const under = (x, y) =>
    browser.execute(
      (x, y) => {
        const page = document.elementsFromPoint(x, y).find((e) => e.matches('.pdf-page'));
        if (!page) return null;
        const box = page.getBoundingClientRect();
        const part = [(x - box.left) / box.width, (y - box.top) / box.height];
        return { width: box.width, part };
      },
      x,
      y,
    );
  const [x, y] = [420, 330];
  const before = await under(x, y);
  await browser.execute(() => {
    const scroller = document.querySelector('.pdf-scroller');
    const steps = (window.steps = []);
    const until = performance.now() + 1500;
    const note = () => {
      const { scrollLeft, scrollTop, scrollWidth, clientWidth, clientHeight } = scroller;
      const now = [scrollLeft, scrollTop, scrollWidth, clientWidth, clientHeight].join();
      if (steps.at(-1) !== now) steps.push(now);
      if (performance.now() < until) requestAnimationFrame(note);
    };
    note();
  });
  await browser.execute(
    `(${PINCH})(document.querySelector('.pdf-canvas'), ${x}, ${y}, [1.2, 1.4]);`,
  );
  await wait(
    async () => Math.abs((await under(x, y)).width / before.width - 1.4) < 0.02,
    'the page did not grow',
  );
  const stays = async (from) => {
    let now;
    await wait(async () => {
      now = (await under(x, y)).part;
      return now.every((value, i) => Math.abs(value - from[i]) < 0.01);
    }, 'the page moved under the fingers').catch(async (error) => {
      const steps = await browser.execute(() => window.steps.join(' | '));
      error.message += `\n${from} to ${now}, scrolled ${steps}`;
      throw error;
    });
  };
  await stays(before.part);

  // A browser with wide scroll bars may refuse to scroll sideways at first.
  await browser.execute(() => {
    const scroller = document.querySelector('.pdf-scroller');
    const { get, set } = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
    let refused = 0;
    Object.defineProperty(scroller, 'scrollLeft', {
      get,
      set(value) {
        if (refused++ >= 3) set.call(this, value);
      },
    });
  });
  const second = await under(x, y);
  await browser.execute(
    `(${PINCH})(document.querySelector('.pdf-canvas'), ${x}, ${y}, [0.9, 0.8]);`,
  );
  await wait(
    async () => Math.abs((await under(x, y)).width / second.width - 0.8) < 0.02,
    'the page did not shrink',
  );
  await stays(second.part);
});

test('lays an EPUB on the table, keeps its place, and comes back', async () => {
  let browser = await reader.start('desk-epub');
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  const book = () =>
    browser.execute(() => document.querySelector('[data-book]')?.dataset.book ?? null);
  const light = () =>
    browser.execute(() => document.querySelector('main ~ [data-light]') !== null);
  assert.equal(await book(), null);
  await browser.keys('d');
  await wait(async () => (await book()) !== null, 'the book is not on the table');
  await sees('[data-desk="oak"]');
  assert.equal(await light(), true);
  assert.equal(await browser.execute(() => document.querySelector('header').inert), true);

  // The table's picture must really load under the security policy.
  await browser.execute(() => {
    window.table = new Image();
    window.table.src = '/desk/oak.jpg';
  });
  await wait(
    () => browser.execute(() => window.table.naturalWidth === 2400),
    'the picture of the table did not load',
  );

  // No line of text may reach into the dark of the spine or over the edge.
  const clear = await browser.execute(() => {
    const page = document.querySelector('[data-book]');
    const box = page.getBoundingClientRect();
    const spine = page.dataset.book === 'spread' ? box.left + box.width / 2 : box.left;
    const view = document.querySelector('foliate-view');
    const { doc } = view.renderer.getContents()[0];
    const frame = doc.defaultView.frameElement.getBoundingClientRect();
    const walker = doc.createTreeWalker(doc.body, 4);
    const range = doc.createRange();
    let nearest = Infinity;
    while (walker.nextNode()) {
      if (!walker.currentNode.data.trim()) continue;
      range.selectNodeContents(walker.currentNode);
      for (const rect of range.getClientRects()) {
        const [left, right] = [rect.left + frame.left, rect.right + frame.left];
        if (right < box.left || left > box.right) continue;
        nearest = Math.min(
          nearest,
          left <= spine && right >= spine
            ? 0
            : Math.min(Math.abs(left - spine), Math.abs(right - spine)),
        );
      }
    }
    return nearest / box.width;
  });
  assert.ok(clear > 0.045, `text is ${(clear * 100).toFixed(1)}% from the spine`);

  await browser.keys('ArrowRight');
  browser = await reader.restart('desk-epub');
  await reader.openBook(NOVEL);
  await wait(async () => (await book()) !== null, 'the table was not remembered');
  await browser.keys('d');
  await wait(async () => (await book()) === null, 'the plain page did not come back');
  assert.equal(await light(), false, 'the light the table turned on stayed on');
});

test('lays the pages of a PDF on the table as whole sheets', async () => {
  const browser = await reader.start('desk-pdf');
  await reader.addFirstBooks('atlas.pdf');
  await reader.openBook(ATLAS);
  await wait(
    () => browser.execute(() => document.querySelector('.pdf-page canvas') !== null),
    'no page was drawn',
  );
  await browser.keys('d');
  await sees('[data-desk]');
  await wait(
    () =>
      browser.execute(() => {
        const page = document.querySelector('.pdf-page').getBoundingClientRect();
        return page.height > 100 && page.height <= innerHeight;
      }),
    'a whole sheet does not fit the window',
  );
  await browser.keys('L');
  await click('label*=Walnut');
  await sees('[data-desk="walnut"]');

  // The light comes from a lamp that can be seen, and the pictures really load.
  await sees('img[data-thing="lamp"]');
  await wait(
    () =>
      browser.execute(() =>
        [...document.querySelectorAll('img[data-thing]')].every(
          (i) => i.naturalWidth > 0,
        ),
      ),
    'a picture on the table did not load',
  );
  await click('label*=Show a lamp');
  await wait(
    () => browser.execute(() => !document.querySelector('[data-thing]')),
    'the table was not cleared',
  );
});

test('a candle flame and steam move, but never the page, and can be stopped', async () => {
  const browser = await reader.start('alive');
  await click('label*=Light');
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  await browser.keys('d');
  await sees('[data-desk]');
  await browser.keys('L');
  await click('span=Candlelight');
  await sees('img[data-thing="flame"]');
  await sees('img[data-thing="steam"]:first-child');
  /** Whether what moves is on the table, and nothing else is. */
  const moving = () =>
    browser.execute(() => {
      const endless = document
        .getAnimations()
        .filter((a) => a.effect.getTiming().iterations === Infinity);
      return {
        count: endless.length,
        onTable: endless.every((a) => a.effect.target.closest('[data-desk]')),
        still: matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    });
  const { count, onTable, still } = await moving();
  assert.equal(onTable, true, 'something besides the table moves');
  assert.equal(count > 0, !still);
  await click('label*=Let candle flames');
  await wait(async () => (await moving()).count === 0, 'the movement did not stop');
  await sees('img[data-thing="flame"]');
});

test('panels keep the color of the page and its light', async () => {
  const browser = await reader.start('mood');
  await click('label*=Light');
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  /** How much red there is for each part of blue: 1 is neutral, and more is warmer. */
  const warmth = () =>
    browser.execute(() => {
      const panel = getComputedStyle(document.querySelector('aside')).backgroundColor;
      const [red, , blue] = panel.match(/[\d.]+/g).map(Number);
      return red / blue;
    });
  await browser.keys('t');
  const plain = await warmth();
  await click('label*=Sepia');
  await wait(async () => (await warmth()) > plain + 0.08, 'the panel stayed white');
  const sepia = await warmth();
  await browser.keys('Escape');
  await browser.keys('L');
  await click('span=Candlelight');
  await wait(async () => (await warmth()) > sepia + 0.08, 'the panel ignored the light');
  await browser.keys('Escape');
  // A window opens above the light, and must not shine beside the page.
  await browser.keys('c');
  await browser.keys('?');
  await sees('dialog[open]');
  const [window, panel] = await browser.execute(() =>
    ['dialog', 'aside'].map(
      (name) => getComputedStyle(document.querySelector(name)).backgroundColor,
    ),
  );
  assert.equal(window, panel);
  await click('dialog button[aria-label="Close"]');
  await browser.$('dialog').waitForExist({ reverse: true });
  await browser.keys('Escape');
  await click('button[aria-label="Back to library"]');
  await sees('button=Add books');
  assert.equal(
    await browser.execute(() =>
      document.documentElement.style.getPropertyValue('--surface'),
    ),
    '',
    'the page color followed the reader into the library',
  );
});
