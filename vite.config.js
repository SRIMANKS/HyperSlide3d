import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      input: [
        fileURLToPath(new URL('./index.html', import.meta.url)),
        fileURLToPath(new URL('./battle/index.html', import.meta.url)),
        fileURLToPath(new URL('./lab/index.html', import.meta.url)),
        fileURLToPath(new URL('./puzzle/index.html', import.meta.url)),
        fileURLToPath(new URL('./levels/index.html', import.meta.url)),
        fileURLToPath(new URL('./settings/index.html', import.meta.url)),
      ],
    },
  },
});
