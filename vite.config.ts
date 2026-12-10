import { defineConfig } from 'vite'

// Two independent entries. The content script must not import anything at
// runtime (content scripts can't be ES modules), so only share *types*.
export default defineConfig({
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome120',
    minify: false,
    modulePreload: false,
    rollupOptions: {
      input: {
        background: 'src/background.ts',
        content: 'src/content.ts',
        popup: 'popup.html'
      },
      output: {
        entryFileNames: '[name].js',
        format: 'es'
      }
    }
  }
})
