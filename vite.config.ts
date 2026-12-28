import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Deneme girişi (test / test) Vercel'in canlı derlemesinde kapalıdır
const testLoginEnabled = process.env.VERCEL_ENV !== 'production';

export default defineConfig({
  define: { __TEST_LOGIN__: JSON.stringify(testLoginEnabled) },
  plugins: [react()],
  server: {
    port: 3000,
    open: true,
  },
  build: {
    outDir: 'dist',
    // Code splitting for better caching
    rollupOptions: {
      output: {
        manualChunks: {
          // Vendor chunk - rarely changes
          vendor: ['react', 'react-dom', 'react-router-dom'],
          // Firebase chunk - large, separate caching
          firebase: ['firebase/app', 'firebase/firestore', 'firebase/auth'],
          // State management
          state: ['zustand'],
        },
      },
    },
    // Reduce chunk size warnings threshold
    chunkSizeWarningLimit: 600,
    // Enable minification
    minify: 'esbuild',
    // Source maps only in development
    sourcemap: false,
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  // Optimize dependencies
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-router-dom', 'zustand'],
  },
});