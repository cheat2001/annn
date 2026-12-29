import { expect, test } from 'vitest';
import { disarm, mayLoad } from './epub-guard';

test('takes out what contacts a server, and keeps styles', () => {
  const doc = new DOMParser().parseFromString(
    `<html xmlns="http://www.w3.org/1999/xhtml"><head>
      <link rel="stylesheet" href="a.css"/>
      <link rel="PreConnect" href="https://one.example"/>
      <link rel="stylesheet dns-prefetch" href="https://two.example"/>
      <link href="https://three.example"/>
      <meta http-equiv="refresh" content="0;url=https://four.example"/>
      <meta http-equiv="Content-Type" content="text/html"/>
    </head><body><p>Text</p><iframe srcdoc="&lt;link rel=preconnect&gt;"/></body></html>`,
    'application/xhtml+xml',
  );
  disarm(doc);
  expect(
    [...doc.querySelectorAll('link')].map((link) => link.getAttribute('href')),
  ).toEqual(['a.css']);
  expect(doc.querySelectorAll('meta')).toHaveLength(1);
  expect(doc.querySelector('iframe')?.hasAttribute('srcdoc')).toBe(false);
  expect(doc.querySelector('p')?.textContent).toBe('Text');
});

test('takes out frames that lead outside the book', () => {
  const frame = (address: string, tag = 'iframe', name = 'src') => {
    const doc = new DOMParser().parseFromString('<p>Text</p>', 'text/html');
    const element = doc.body.appendChild(doc.createElement(tag));
    element.setAttribute(name, address);
    disarm(doc);
    return element.getAttribute(name);
  };
  for (const address of [
    'https://one.example/',
    '//two.example/',
    '\\\\three.example/',
    ' ht\ntps://four.example/',
    'https:five.example',
    'data:text/html,six',
  ]) {
    expect(frame(address), address).toBeNull();
    expect(frame(address, 'object', 'data'), address).toBeNull();
    expect(frame(address, 'embed'), address).toBeNull();
  }
  for (const address of ['page.xhtml', '../video/one.xhtml#part', '/OEBPS/two.xhtml'])
    expect(frame(address)).toBe(address);
});

test('refuses pages that would not be looked through', () => {
  for (const type of [
    'application/xhtml+xml',
    'image/svg+xml',
    'image/png',
    'font/woff2',
  ])
    expect(mayLoad(type)).toBe(true);
  for (const type of ['application/xml', 'TEXT/HTML', 'text/html; charset=utf-8', null])
    expect(mayLoad(type)).toBe(false);
});
