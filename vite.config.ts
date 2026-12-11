import { defineConfig, Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

// `npm run build`          -> normal Vercel build (dist/)
// `npm run build:single`   -> one self-contained HTML file (dist-single/)
// `npm run build:preview`  -> Phaser + fonts from CDNs, only our own code and assets (dist-preview/)
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const previewHtml = (): Plugin => ({
  name: 'preview-html',
  transformIndexHtml(html) {
    return html.replace('</head>',
      '  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@600;800&display=swap" />\n' +
      '  <script src="https://cdnjs.cloudflare.com/ajax/libs/phaser/3.90.0/phaser.min.js"></script>\n</head>');
  },
});

export default defineConfig(({ mode }) => {
  const preview = mode === 'preview';
  return {
    base: './',
    plugins: mode === 'single' ? [viteSingleFile()] : preview ? [previewHtml()] : [],
    resolve: preview ? {
      alias: [
        { find: /^phaser$/, replacement: r('./build/phaser-global.ts') },
        { find: /^@fontsource\/.*\.css$/, replacement: r('./build/empty.css') },
      ],
    } : undefined,
    build: {
      outDir: mode === 'single' ? 'dist-single' : preview ? 'dist-preview' : 'dist',
      assetsInlineLimit: mode === 'single' ? 100_000_000 : 4096,
      chunkSizeWarningLimit: 2000,
    },
  };
});
