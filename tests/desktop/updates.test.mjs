import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel } from './fixtures.mjs';
import { Reader } from './reader.mjs';
import { Releases, makeKey, release } from './updates.mjs';

const keys = mkdtempSync(join(tmpdir(), 'annn-keys-'));
const key = makeKey(join(keys, 'test.key'));
const releases = await new Releases().open();
const reader = new Reader(releases.env(key));
const { file, click, sees, reads } = reader;

before(() => writeNovel(file('novel.epub')));
afterEach(reader.quit);
after(() => {
  releases.close();
  reader.cleanUp();
  rmSync(keys, { recursive: true, force: true });
});

test('goes online for updates only once the reader agrees', async () => {
  releases.publish(
    release(key, file('a'), '99.0.0', { notes: 'A warmer candle\n<b>x</b>' }),
  );
  const browser = await reader.start();
  await reader.addFirstBooks('novel.epub');
  await sees('p=Should ANNN look for new versions when it opens?');
  assert.equal(releases.asked, 0);
  await click('button=Yes, look for them');
  await reads('ANNN 99.0.0 is ready');
  assert.equal(releases.asked, 1);

  // It says so in the library only, and is not repeated once postponed.
  await reader.openBook('The Lamp by the River');
  assert.doesNotMatch(await reader.text('body'), /99\.0\.0/);
  await click('button[aria-label="Back to library"]');
  await click('button=See what’s new');
  // The notes are shown as they are, and never as HTML.
  await reads('A warmer candle');
  await reads('<b>x</b>');
  await click('button=Later');
  await browser.$('button=See what’s new').waitForExist({ reverse: true });
  assert.equal(releases.asked, 1);

  // The answer is remembered.
  await reader.restart();
  await reads('ANNN 99.0.0 is ready');
  assert.equal(releases.asked, 2);
});

test('refuses updates that are not genuine, and keeps working', async () => {
  const cases = [
    ['tampered', { sent: 'something else' }, 'isn’t a genuine ANNN update'],
    // A genuine old version, offered as a new one to bring its mistakes back.
    ['old', { signedAs: '0.1.0' }, 'isn’t a genuine ANNN update'],
    // Genuine, but nothing installed the copy that tests run.
    ['good', {}, 'can’t update itself'],
  ];
  for (const [name, how, answer] of cases) {
    releases.publish(release(key, file(name), '99.0.0', how));
    await reader.start();
    await click('button=See what’s new');
    await click('button=Update now');
    await reads(answer);
    await sees('button=Open the download page');
    await click('dialog button[aria-label="Close"]');
    await reader.openBook('The Lamp by the River');
    await reader.quit();
  }
});

test('says when there is nothing newer, or no connection', async () => {
  releases.publish(release(key, file('same'), '0.0.1'));
  await reader.start('other');
  await click('button=Open my library');
  await click('button=Settings');
  const asked = releases.asked;
  await click('button=Check for updates');
  await reads('You have the newest version.');
  assert.equal(releases.asked, asked + 1);
  releases.publish(null);
  await click('button=Check for updates');
  await reads('couldn’t reach GitHub');
});
