/**
 * The Content Security Policy stops a book's scripts and requests, but not everything that
 * tells a server the book was opened: a link can ask WebKit to connect to a server ahead of
 * time, and no policy covers that. Chromium, which Windows uses, also connects to the server
 * of a frame before it asks the policy whether the frame may load. Those are taken out before
 * a chapter is shown.
 */

const PARSED = ['application/xhtml+xml', 'text/html', 'image/svg+xml'];

/** Files that would be shown as a page without passing through `disarm` are not loaded. */
export const mayLoad = (type: string | null) =>
  type !== null && (PARSED.includes(type) || !/xml|html/i.test(type));

/**
 * Whether an address could lead out of the book: it names a scheme or a server. Browsers skip
 * white space and control characters in an address, so they cannot hide one here either.
 */
const leaves = (address: string) =>
  /^([a-z][a-z\d+.-]*:|[\\/]{2})/i.test(address.replace(/[\s\p{Cc}]/gu, ''));

/** Changes a chapter in place. */
export function disarm(doc: Document) {
  for (const link of doc.querySelectorAll('link')) {
    const kinds = (link.getAttribute('rel') ?? '').toLowerCase().trim().split(/\s+/);
    const isStyle = kinds.every((kind) => kind === 'stylesheet' || kind === 'alternate');
    if (!isStyle) link.remove();
  }
  for (const meta of doc.querySelectorAll('meta[http-equiv]')) {
    if (meta.getAttribute('http-equiv')?.toLowerCase() !== 'content-type') meta.remove();
  }
  // A page written inside an attribute, which nothing else here would look into.
  for (const frame of doc.querySelectorAll('[srcdoc]')) frame.removeAttribute('srcdoc');
  for (const name of ['src', 'data'])
    for (const frame of doc.querySelectorAll(
      `iframe[${name}], frame[${name}], embed[${name}], object[${name}]`,
    ))
      if (leaves(frame.getAttribute(name)!)) frame.removeAttribute(name);
}

/** `target` announces each file and each parsed page of a book before it is used. */
export function guard(target: EventTarget) {
  target.addEventListener('load', (event) => {
    const { detail } = event as CustomEvent<{ type: string | null; allow: boolean }>;
    if (!mayLoad(detail.type)) detail.allow = false;
  });
  target.addEventListener('document', (event) =>
    disarm((event as CustomEvent<Document>).detail),
  );
}
