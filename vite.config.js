import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, './shared'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/xlsx/')) return 'vendor-xlsx';
          if (id.includes('/jspdf')) return 'vendor-jspdf';
          if (id.includes('/recharts/') || id.includes('/d3-') || id.includes('/victory-vendor/')) return 'vendor-charts';
          if (id.includes('/html2canvas/')) return 'vendor-html2canvas';
          if (id.includes('/@astryxdesign/') || id.includes('/@stylexjs/')) return 'vendor-ui';
          return undefined;
        },
      },
    },
  },
})
