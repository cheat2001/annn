// Builds small books for the desktop tests, so no binary files live in the repository.
import { writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';

/** A minimal ZIP writer. */
export function zip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(content);
    const packed = deflateRawSync(data);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // version needed
    common.writeUInt16LE(0x0800, 2); // names are UTF-8
    common.writeUInt16LE(8, 4); // deflate
    common.writeUInt16LE(0x21, 8); // 1 January 1980
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBytes.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, nameBytes, packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(
      Buffer.concat([
        Buffer.from('PK\x01\x02\x14\x00', 'latin1'),
        common,
        tail,
        nameBytes,
      ]),
    );
    parts.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

const page = (title, body, head = '') =>
  `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title>${head}</head><body>${body}</body></html>`;

/** `chapters` is a list of { title, body, head? }. */
export function writeEpub(path, { title, author, chapters, extra = {} }) {
  const items = chapters
    .map(
      (_, i) =>
        `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`,
    )
    .join('');
  const files = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml':
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'book.opf': `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${title}</dc:identifier><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items}${Object.keys(
      extra,
    )
      .map(
        (name, i) =>
          `<item id="x${i}" href="${name}" media-type="${name.endsWith('.js') ? 'text/javascript' : 'application/xml'}"/>`,
      )
      .join(
        '',
      )}</manifest><spine>${chapters.map((_, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>`,
    'nav.xhtml': page(
      'Contents',
      `<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol>${chapters.map((c, i) => `<li><a href="c${i}.xhtml">${c.title}</a></li>`).join('')}</ol></nav>`,
    ),
    ...extra,
  };
  chapters.forEach(({ title, body, head }, i) => {
    files[`c${i}.xhtml`] = page(title, body, head);
  });
  writeFileSync(path, zip(files));
}

const sentences = [
  'The lamp was still lit when she turned the page.',
  'Outside, the river carried the last of the light toward the lake.',
  'Nobody in the house had noticed how late it was.',
  'He read the sentence twice, and then once more, slowly.',
  'It is a curious thing, she thought, that a story can wait for you.',
];

/** `preface` goes before everything in the first chapter, as in a new edition. */
export function writeNovel(
  path,
  { preface = '', cut = '', words = Infinity, chapters = 3 } = {},
) {
  const paragraphs = (chapter) =>
    Array.from({ length: 40 }, (_, p) => {
      const text = sentences
        .map((_, i) => sentences[(p + i) % sentences.length])
        .join(' ')
        .split(' ')
        .slice(0, words)
        .join(' ');
      return `<p>${text}</p>`;
    }).join('') + `<p>The unusual word serendipity${chapter} appears here.</p>`;
  writeEpub(path, {
    title: 'The Lamp by the River',
    author: 'A. Reader',
    chapters: [
      {
        title: 'Evening',
        body: `<h1>Evening</h1>${preface}<p>Only the heron saw the boat leave.</p><p>A green door stood open.</p>${paragraphs(1)}`.replace(
          cut,
          '',
        ),
      },
      { title: 'Night', body: `<h1>Night</h1>${paragraphs(2)}` },
      {
        title: 'ព្រឹក',
        body: `<h1>ព្រឹក</h1><p lang="km">ខ្ញុំចូលចិត្តអានសៀវភៅនៅពេលល្ងាច។</p>${paragraphs(3)}`,
      },
    ].slice(0, chapters),
  });
}

/** Tries everything a hostile book could: scripts, network requests, redirects, forms. */
export function writeHostile(path, server) {
  const run = (name) =>
    `(function(){try{window.top.__hostile=(window.top.__hostile||[]).concat('${name}')}catch(e){}})()`;
  writeEpub(path, {
    title: 'Hostile',
    author: 'Nobody',
    extra: {
      'evil.js': run('packaged'),
      'frame.xml': `<html xmlns="http://www.w3.org/1999/xhtml"><head><link rel="preconnect" href="${server}"/></head></html>`,
    },
    chapters: [
      {
        title: 'Traps',
        head: `<script>${run('inline')}</script><script src="evil.js"></script><script src="${server}/remote.js"></script><link rel="stylesheet" href="${server}/remote.css"/><link rel="preconnect" href="${server}"/><link rel="prefetch" href="${server}/prefetch.html"/><link rel="preload" as="image" href="${server}/preload.png"/><style>@import url("${server}/import.css");body{background:url("${server}/background.png")}</style>`,
        body: `<p>Visible text.</p><img src="missing.png" onerror="${run('onerror')}"/><img src="${server}/track.png"/><svg xmlns="http://www.w3.org/2000/svg" onload="${run('svg-onload')}"><script>${run('svg-script')}</script></svg><iframe src="${server}/frame.html"></iframe><iframe src="frame.xml"></iframe><iframe srcdoc="&lt;link rel=preconnect href=${server}&gt;"></iframe><iframe srcdoc="&lt;script&gt;top.__hostile=['srcdoc']&lt;/script&gt;"></iframe><object data="${server}/object.html"></object><video src="${server}/video.mp4" autoplay="autoplay"></video><form action="${server}/form"><button id="submit">Go</button></form><a id="js" href="javascript:${run('js-url')}">click</a><details open="open" ontoggle="${run('ontoggle')}"><summary>s</summary></details>`,
      },
      {
        title: 'Redirect',
        head: `<meta http-equiv="refresh" content="0;url=${server}/refresh.html"/>`,
        body: '<p>Still here.</p>',
      },
    ],
  });
}

/** A PDF with a contents entry every ten pages. */
export function writePdf(path, { title, pages }) {
  const objects = [];
  const add = (body) => objects.push(body);
  const kids = Array.from({ length: pages }, (_, i) => `${5 + i * 2} 0 R`).join(' ');
  const chapters = Math.ceil(pages / 10);
  const firstChapter = 5 + pages * 2;
  add(`<</Type/Catalog/Pages 2 0 R/Outlines 4 0 R>>`);
  add(`<</Type/Pages/Count ${pages}/Kids[${kids}]>>`);
  add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>');
  add(
    `<</Type/Outlines/Count ${chapters}/First ${firstChapter} 0 R/Last ${firstChapter + chapters - 1} 0 R>>`,
  );
  for (let i = 0; i < pages; i++) {
    add(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 595]/Contents ${6 + i * 2} 0 R/Resources<</Font<</F 3 0 R>>>>>>`,
    );
    const lines = Array.from(
      { length: 20 },
      (_, l) => `(${sentences[(i + l) % sentences.length]}) Tj T*`,
    ).join(' ');
    const stream = `BT /F 18 Tf 40 530 Td (Page ${i + 1} of the atlas) Tj ET BT /F 11 Tf 40 490 Td 18 TL ${lines} (Marker number ${i + 1} ends here.) Tj ET`;
    add(`<</Length ${stream.length}>>stream\n${stream}\nendstream`);
  }
  for (let i = 0; i < chapters; i++) {
    const next = i + 1 < chapters ? `/Next ${firstChapter + i + 1} 0 R` : '';
    add(
      `<</Title(Part ${i + 1})/Parent 4 0 R/Dest[${5 + i * 20} 0 R/XYZ 0 595 0]${next}>>`,
    );
  }
  add(`<</Title(${title})/Author(M. Mapmaker)>>`);
  let file = '%PDF-1.7\n';
  const offsets = objects.map((body, i) => {
    const at = file.length;
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objects.length + 1}/Root 1 0 R/Info ${objects.length} 0 R>>\nstartxref\n${xref}\n%%EOF`;
  writeFileSync(path, file, 'latin1');
}
