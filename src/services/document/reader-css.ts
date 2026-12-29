import literata from '@fontsource-variable/literata/wght.css?inline';
import literataItalic from '@fontsource-variable/literata/wght-italic.css?inline';
import grotesk from '@fontsource-variable/hanken-grotesk/wght.css?inline';
import khmer from '@fontsource-variable/noto-serif-khmer/wght.css?inline';
import type { ReaderStyle } from '@/stores/settings';
import type { PageColors } from './types';

const KHMER = "'Noto Serif Khmer Variable'";

const FONTS: Record<ReaderStyle['font'], string | null> = {
  book: `'Literata Variable', ${KHMER}, Georgia, serif`,
  sans: `'Hanken Grotesk Variable', ${KHMER}, system-ui, sans-serif`,
  khmer: `${KHMER}, 'Literata Variable', serif`,
  system: `system-ui, ${KHMER}, sans-serif`,
  original: null,
};

/** Chapters live in their own documents, so fonts need complete addresses. */
export function fontFaces(origin: string): string {
  return [literata, literataItalic, grotesk, khmer]
    .join('\n')
    .replace(/url\((['"]?)\//g, `url($1${origin}/`);
}

/** The reader's choices as CSS that wins over the book's own. */
export function readerCss(style: ReaderStyle, colors: PageColors): string {
  const font = FONTS[style.font];
  const prose = 'p, li, blockquote, dd, dt';
  return `
    @media screen {
      html {
        color-scheme: ${colors.dark ? 'dark' : 'light'};
        font-size: ${style.fontSize}px !important;
        color: ${colors.ink} !important;
        background: none !important;
      }
      body {
        color: inherit !important;
        background: none !important;
        ${font ? `font-family: ${font} !important;` : ''}
      }
      ${font ? `:is(${prose}, div, span, a, em, i, b, strong, h1, h2, h3, h4, h5, h6):not(:is(pre, code, kbd, samp), :is(pre, code) *) { font-family: inherit !important; }` : ''}
      ${prose} {
        line-height: ${style.lineHeight} !important;
        ${style.align === 'original' ? '' : `text-align: ${style.align} !important;`}
        ${style.align === 'justify' ? '-webkit-hyphens: auto; hyphens: auto;' : ''}
        hanging-punctuation: allow-end last;
        widows: 2;
        orphans: 2;
      }
      p { margin-block: ${style.paragraphSpacing}em !important; }
      ${
        colors.dark
          ? `:is(${prose}, div, span, h1, h2, h3, h4, h5, h6, td, th) { color: inherit !important; background-color: transparent !important; }`
          : ''
      }
      a:any-link { color: inherit !important; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
      pre { white-space: pre-wrap !important; }
      img, svg, video { max-width: 100% !important; }
      ::highlight(annn-spoken) { background-color: rgb(224 162 60 / ${colors.dark ? 0.2 : 0.26}); }
      ::highlight(annn-word) { background-color: rgb(224 162 60 / ${colors.dark ? 0.42 : 0.6}); }
      ::selection { background: rgb(224 162 60 / 0.38); }
    }`;
}
