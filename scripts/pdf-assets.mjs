// PDF.js loads character maps, fonts and image decoders as separate files when a
// document needs them. Copy them where Vite will bundle them.
import { cpSync, rmSync } from 'node:fs';

rmSync('public/pdfjs', { recursive: true, force: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(`node_modules/pdfjs-dist/${folder}`, `public/pdfjs/${folder}`, {
    recursive: true,
  });
}
