import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true, // Allow external access
    allowedHosts: [
      'hoamegle.ngrok.app',
      '.ngrok.app', // Allow any ngrok subdomain
      '.ngrok.io'   // Allow any ngrok.io subdomain (older format)
    ]
  }
});


