import { platform, type Book } from '@/services/platform';

const COVER_WIDTH = 480;
/** Titles that software fills in, such as "Microsoft Word - draft2.doc". */
const USELESS_TITLE = /^(untitled|microsoft \w+ - |.*\.(docx?|indd|pdf|tex|dvi|qxd)$)/i;

/** Reads a PDF's title and author and draws its first page as the cover. */
export async function inspectPdf(book: Book): Promise<Book> {
  let title = '';
  let author = '';
  let cover = new Uint8Array();
  const { openPdf } = await import('./pdfjs');
  const task = openPdf(book);
  // A locked PDF still belongs in the library; its password is asked for on opening.
  task.onPassword = () => void task.destroy();
  try {
    const pdf = await task.promise;
    const { info } = await pdf.getMetadata();
    const details = info as { Title?: unknown; Author?: unknown };
    if (typeof details.Title === 'string' && !USELESS_TITLE.test(details.Title)) {
      title = details.Title;
    }
    if (typeof details.Author === 'string') author = details.Author;

    const page = await pdf.getPage(1);
    const natural = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: COVER_WIDTH / natural.width });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    // Drawing for the screen waits for frames, and a covered window has none.
    const intent = document.hidden ? 'print' : 'display';
    await page.render({ canvas, viewport, intent }).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (blob) cover = new Uint8Array(await blob.arrayBuffer());
  } catch {
    // Damaged or locked: keep the file name as the title and use a plain cover.
  } finally {
    await task.destroy();
  }
  return platform.savePdfDetails(book.id, title, author, cover);
}
