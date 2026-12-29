import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './app.mjs';

/** One reader's computer: a data folder that outlives restarts, and what tests do in it. */
export class Reader {
  #root = mkdtempSync(join(tmpdir(), 'annn-e2e-'));
  #env;
  #app = null;

  constructor(env = {}) {
    this.#env = env;
  }

  file = (name) => join(this.#root, name);

  /** Tells the app what its file dialogs should return. */
  choose = (...names) =>
    writeFileSync(this.file('choice.txt'), names.map(this.file).join('\n'));

  async start(data = 'data') {
    this.#app = await launch(this.file(data), {
      env: { ANNN_E2E_CHOICE_FILE: this.file('choice.txt'), ...this.#env },
    });
    this.browser = this.#app.browser;
    return this.browser;
  }

  /** Settings and positions are saved shortly after the last change. */
  async restart(data) {
    await this.browser.pause(1000);
    await this.quit();
    return this.start(data);
  }

  quit = async () => {
    await this.#app?.quit();
    this.#app = null;
  };

  cleanUp = () => rmSync(this.#root, { recursive: true, force: true });

  /** On other systems nobody can look at the window, so a failure says what was on it. */
  #explain = async (error) => {
    const shown = await this.browser
      .execute(() => {
        // The technical message of an error is folded away.
        for (const details of document.querySelectorAll('details')) details.open = true;
        return document.body.innerText.slice(0, 700);
      })
      .catch(() => 'nothing: the window did not answer');
    error.message += `\nOn screen: ${shown.replace(/\s+/g, ' ')}`;
    throw error;
  };

  wait = (check, message) =>
    this.browser
      .waitUntil(check, {
        timeout: 15_000,
        interval: 150,
        timeoutMsg: message,
      })
      .catch(this.#explain);

  text = (selector) => this.browser.$(selector).getText();

  click = async (selector) => {
    const element = this.browser.$(selector);
    await element.waitForExist({ timeout: 10_000 }).catch(this.#explain);
    await element.click();
  };

  /** Chooses from a menu. WebKit's driver sets the value without telling the page. */
  pick = (option) =>
    this.browser.execute((name) => {
      const choice = [...document.querySelectorAll('option')].find(
        ({ text }) => text === name,
      );
      const menu = choice.closest('select');
      menu.value = choice.value;
      menu.dispatchEvent(new Event('change', { bubbles: true }));
    }, option);

  sees = (selector) =>
    this.browser.$(selector).waitForExist({ timeout: 15_000 }).catch(this.#explain);

  /** Waits for some words to appear anywhere on screen. */
  reads = (words) =>
    this.wait(
      () => this.browser.execute((text) => document.body.innerText.includes(text), words),
      `“${words}” never appeared`,
    );

  async addFirstBooks(...names) {
    this.choose(...names);
    await this.click('button=Open my library');
    await this.click('button=Add books');
    await this.sees('p*=added');
  }

  async openBook(title) {
    await this.click(`button[aria-label^="Read ${title}"]`);
    await this.sees('input[aria-label="Position in book"]');
  }

  /** Reads something from the open EPUB chapter. Sent whole, as the app forbids eval. */
  inChapter = (read) =>
    this.browser.execute(`
      const view = document.querySelector('foliate-view');
      const doc = view?.renderer?.getContents()[0]?.doc;
      return doc ? (${read})(doc) : null;`);

  /** Selects the first occurrence of some words, as dragging over them would. */
  async select(words, scope = 'chapter') {
    const code = `(doc) => {
      const root = ${scope === 'chapter' ? 'doc.body' : `doc.querySelector(${JSON.stringify(scope)})`};
      const walker = doc.createTreeWalker(root, 4);
      const words = ${JSON.stringify(words)};
      while (walker.nextNode()) {
        const at = walker.currentNode.data.indexOf(words);
        if (at < 0) continue;
        const range = doc.createRange();
        range.setStart(walker.currentNode, at);
        range.setEnd(walker.currentNode, at + words.length);
        doc.getSelection().removeAllRanges();
        doc.getSelection().addRange(range);
        return true;
      }
      return false;
    }`;
    const run = () =>
      scope === 'chapter'
        ? this.inChapter(code)
        : this.browser.execute(`return (${code})(document);`);
    await this.wait(run, `“${words}” is not on the page`);
    await this.sees('[role=dialog][aria-label="Selected text"]');
  }
}
