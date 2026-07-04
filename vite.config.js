import { defineConfig } from 'vite';

export default defineConfig({
  // Vite runs on localhost which satisfies MediaPipe's HTTPS/localhost requirement
  server: {
    port: 5173,
    open: true, // auto-open browser on npm run dev
  },
});
