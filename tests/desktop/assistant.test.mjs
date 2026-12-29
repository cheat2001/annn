import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, delimiter } from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { writeNovel } from './fixtures.mjs';
import { Reader } from './reader.mjs';

const NOVEL = 'The Lamp by the River';
const KEY = 'sk-test-0123456789';

/** Stands in for the AI services. Answers in pieces, as they do, and records requests. */
const seen = [];
let reply = [];
let hold = false;
const server = createServer(async (request, response) => {
  let body = '';
  for await (const piece of request) body += piece;
  const path = request.url.split('?')[0];
  seen.push({ path, headers: request.headers, body: body && JSON.parse(body) });
  if (request.headers.authorization !== `Bearer ${KEY}`) {
    response.writeHead(401, { 'content-type': 'application/json' });
    return response.end(
      '{"type":"error","error":{"type":"authentication_error","message":"Wrong key"}}',
    );
  }
  if (path === '/models') {
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(
      JSON.stringify({
        data: [
          { id: 'gpt-old', created: 1 },
          { id: 'gpt-new', created: 2 },
          { id: 'text-embedding-9', created: 3 },
        ],
      }),
    );
  }
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  const event = (type, data) =>
    response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  if (path === '/v1/messages') {
    event('message_start', {
      message: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-6',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    });
    event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (const text of reply)
      event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    event('content_block_stop', { index: 0 });
    event('message_delta', {
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 9 },
    });
    event('message_stop', {});
    return response.end();
  }
  const chunk = (choice) =>
    response.write(`data: ${JSON.stringify({ choices: [choice] })}\n\n`);
  for (const content of reply) chunk({ delta: { content } });
  if (hold) return;
  chunk({ delta: {}, finish_reason: 'stop' });
  response.end('data: [DONE]\n\n');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const reader = new Reader({
  ANNN_E2E_AI_URL: `http://127.0.0.1:${server.address().port}`,
  get PATH() {
    return `${reader.file('bin')}${delimiter}${process.env.PATH}`;
  },
});
const { file, click, sees, wait, reads } = reader;
const TOOL = process.platform === 'win32' ? 'bin/claude.cmd' : 'bin/claude';
const asked = () => seen.filter(({ path }) => !path.endsWith('/models'));

before(() => {
  writeNovel(file('novel.epub'));
  // Stands in for Claude Code, found first because its folder leads the PATH.
  mkdirSync(file('bin'));
  writeFileSync(
    file('bin/claude.mjs'),
    `import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
if (process.argv[2] === '--version') {
  console.log('9.9.9 (Stand-in)');
  process.exit();
}
const [question, asked] = ${JSON.stringify([file('question.txt'), file('asked.txt')])};
writeFileSync(question, readFileSync(0));
if (/^wait\\r?$/m.test(readFileSync(question, 'utf8'))) {
  writeFileSync(${JSON.stringify(file('waiting.txt'))}, String(process.pid));
  await sleep(30_000);
}
renameSync(question, asked);
console.log('{"type":"stream_event","event":{"delta":{"type":"text_delta","text":"Answered by a tool"}}}');
console.log('{"type":"result","is_error":false,"stop_reason":"end_turn"}');
`,
  );
  // Started the way npm starts its programs on each system.
  if (process.platform === 'win32')
    writeFileSync(
      file(TOOL),
      `@"${process.execPath}" "${file('bin/claude.mjs')}" %*\r\n`,
    );
  else
    writeFileSync(
      file(TOOL),
      `#!/bin/sh\nexec '${process.execPath}' '${file('bin/claude.mjs')}' "$@"\n`,
      { mode: 0o755 },
    );
});
afterEach(reader.quit);
after(() => {
  reader.cleanUp();
  server.closeAllConnections();
  server.close();
});

test('asks nothing of anyone until the reader sets up an AI and agrees', async () => {
  const browser = await reader.start();
  await reader.addFirstBooks('novel.epub');
  await reader.openBook(NOVEL);
  await reader.select('heron');
  assert.equal(await browser.$('button=Explain').isExisting(), false);
  await browser.keys('Escape');
  await browser.keys('a');
  await click('button=Set up in Settings');

  await click('button=Add OpenAI');
  await browser.$('dialog input[type=password]').setValue('sk-wrong');
  await click('button=Save and check connection');
  await reads('didn’t accept the key');
  await browser.$('dialog input[type=password]').setValue(KEY);
  await click('button=Save and check connection');
  await reads('Models available: 2.');
  assert.equal(await browser.$('dialog select').getValue(), 'gpt-new');
  await click('button=Save');
  await reads('Asks you before sending anything');

  await click('button=Library');
  await reader.openBook(NOVEL);
  await reader.select('heron');
  await click('button=Explain');
  await reads('Send text to OpenAI?');
  await click('button=Cancel');
  await browser.pause(300);
  assert.equal(asked().length, 0);

  reply = [
    'A **her',
    'on** is a wading bird [1], seen again [9].\n\nBeyond the ',
    'book: They fish.',
  ];
  await browser.keys('Escape');
  await reader.select('heron');
  await click('button=Explain');
  await click('button=Agree and send');
  await reads('They fish.');
  await reads('Sent ');
  const [{ path, body }] = asked();
  assert.equal(path, '/chat/completions');
  assert.equal(body.model, 'gpt-new');
  const sent = body.messages.at(-1).content;
  assert.match(sent, /<part number="1" title="Evening">[\s\S]*Only the heron saw/);
  assert.match(sent, /<selection>heron<\/selection>/);
  // The rest of the book was not chosen, so it stays here.
  assert.doesNotMatch(sent, /serendipity/);

  // A real part can be opened; one the AI made up cannot.
  await sees('aside button[title="Go to Evening"]');
  assert.equal(await browser.$$('aside article button[title]').length, 2);
  await reads('[9]');
});

test('keeps the key out of ANNN’s files, and remembers the choice', async () => {
  const browser = await reader.start();
  await click('button=Settings');
  await reads('You agreed to send text to');
  for (const name of readdirSync(file('data')).filter((name) => name.startsWith('annn')))
    assert.equal(readFileSync(file(`data/${name}`)).includes(KEY), false, name);
  await click('label*=Keep conversations');
  await browser.pause(500);

  await click('button=Library');
  await reader.openBook(NOVEL);
  await browser.keys('a');
  reply = ['A quiet evening [1].'];
  await click('button=Summarize this chapter');
  await reads('A quiet evening');
  assert.match(asked().at(-1).body.messages.at(-1).content, /serendipity1/);
  assert.doesNotMatch(asked().at(-1).body.messages.at(-1).content, /serendipity2/);

  // A follow-up carries the conversation, and can be stopped.
  hold = true;
  reply = ['Because'];
  await browser.$('aside textarea').setValue('Why?');
  await browser.keys('Enter');
  await reads('Because');
  await click('button[aria-label="Stop"]');
  await reads('Stopped.');
  hold = false;
  assert.deepEqual(
    asked()
      .at(-1)
      .body.messages.map(({ role }) => role),
    ['system', 'user', 'assistant', 'user'],
  );

  await reader.restart();
  await reader.openBook(NOVEL);
  await reader.browser.keys('a');
  await click('aside li button:first-child');
  await reads('A quiet evening');
});

test('uses a command-line tool, and names it before sending anything', async () => {
  const browser = await reader.start();
  await click('button=Settings');
  await click('button=Use an AI tool you have');
  await reads('9.9.9 (Stand-in)');
  await click('button[aria-label="Use Claude Code"]');
  await click('button=Save and check program');
  await reads('Found: 9.9.9 (Stand-in)');
  await click('button=Save');
  await reads('Asks you before sending anything to Claude Code');

  reader.choose(TOOL);
  await click('button=Use an AI tool you have');
  await click('button[aria-label="Choose the file for Another program"]');
  await browser.$('dialog textarea').setValue('--version');
  await click('button=Save');
  await reads(`${basename(TOOL)} --version`);
  await click(`button[aria-label$="${basename(TOOL)}"]`);
  await click('button=Remove');
  await browser.$('dialog').waitForExist({ reverse: true });

  await click('button=Library');
  await reader.openBook(NOVEL);
  await browser.keys('a');
  await reader.pick('Claude Code');
  const before = asked().length;
  await click('button=Give me revision questions');
  await reads('Claude Code on this computer, which uses Anthropic’s service');
  assert.equal(existsSync(file('asked.txt')), false);
  await click('button=Agree and send');
  await reads('Answered by a tool');
  assert.match(
    readFileSync(file('asked.txt'), 'utf8'),
    /^Instructions:[\s\S]*serendipity1/,
  );
  assert.equal(asked().length, before);

  await browser.$('aside textarea').setValue('wait');
  await browser.keys('Enter');
  await reads('Thinking…');
  await wait(
    () => existsSync(file('waiting.txt')) && readFileSync(file('waiting.txt'), 'utf8'),
    'the tool was not started',
  );
  await click('button[aria-label="Stop"]');
  await reads('Stopped.');
  // The script that starts the tool is gone, and so must be the tool itself.
  const tool = Number(readFileSync(file('waiting.txt'), 'utf8'));
  await wait(() => {
    try {
      return !process.kill(tool, 0);
    } catch {
      return true;
    }
  }, 'the tool went on after it was stopped');

  await browser.keys('Escape');
  await browser.keys('Escape');
  await click('button=Settings');
  await click('button[aria-label="Change Claude Code"]');
  await click('button=Remove');
  await browser.$('dialog').waitForExist({ reverse: true });
});

test('talks to Claude in its own protocol, and takes back permission', async () => {
  const browser = await reader.start();
  await click('button=Settings');
  await click('button=Stop sending');
  await reads('Asks you before sending anything');
  await click('button[aria-label="Change OpenAI"]');
  await click('button=Remove');
  await wait(
    async () => !(await browser.$('button[aria-label="Change OpenAI"]').isExisting()),
    'the provider was not removed',
  );
  await click('button=Add Claude');
  await browser.$('dialog input[type=password]').setValue(KEY);
  await click('button=Save');
  await reads('claude-opus-5-6');

  // Checking a new service saves it once, with the model it found.
  await click('button=Add another service');
  await browser
    .$('input[type=url]')
    .setValue(`http://127.0.0.1:${server.address().port}/`);
  await browser.$('dialog input[type=password]').setValue(KEY);
  await click('button=Save and check connection');
  await reads('Models available: 3.');
  await click('button=Save');
  await sees('button[aria-label^="Change http://127.0.0.1"]');
  assert.equal(await browser.$$('main button[aria-label^="Change "]').length, 2);

  await click('button=Library');
  await reader.openBook(NOVEL);
  await browser.keys('c');
  await click('button=ព្រឹក');
  await browser.keys('Escape');
  await reader.select('សៀវភៅ');
  reply = ['It means ', '“book”.'];
  await click('button=Translate');
  await click('button=Agree and send');
  await reads('It means “book”.');
  const { path, body } = asked().at(-1);
  assert.equal(path, '/v1/messages');
  assert.match(
    body.messages[0].content[1].text,
    /Translate the selected text into Khmer/,
  );
  assert.equal(body.messages[0].content[0].cache_control.type, 'ephemeral');
});
