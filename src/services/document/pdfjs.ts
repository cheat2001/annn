// The usual build needs functions that WebKit on macOS 15 does not have, and there no PDF opens.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { platform, type Book } from '@/services/platform';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Lets PDF.js fetch only the parts of a file it needs, however large the file is. */
class LibraryTransport extends pdfjs.PDFDataRangeTransport {
  #url: string;
  #abort = new AbortController();

  constructor(book: Book) {
    super(book.fileSize, null);
    this.#url = platform.bookUrl(book.id);
  }

  override requestDataRange(begin: number, end: number) {
    fetch(this.#url, {
      headers: { Range: `bytes=${begin}-${end - 1}` },
      signal: this.#abort.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Reading the book failed: ${response.status}`);
        this.onDataRange(begin, new Uint8Array(await response.arrayBuffer()));
      })
      .catch(() => this.onDataRange(begin, null));
  }

  override abort() {
    this.#abort.abort();
  }
}

const assets = (folder: string) => new URL(`/pdfjs/${folder}/`, location.origin).href;

export function openPdf(book: Book) {
  return pdfjs.getDocument({
    range: new LibraryTransport(book),
    rangeChunkSize: 256 * 1024,
    disableAutoFetch: true,
    disableStream: true,
    cMapUrl: assets('cmaps'),
    standardFontDataUrl: assets('standard_fonts'),
    wasmUrl: assets('wasm'),
    iccUrl: assets('iccs'),
    // Never run the scripts a PDF can carry.
    enableXfa: false,
  });
}

export { pdfjs };
