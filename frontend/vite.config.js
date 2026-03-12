import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  preview: {
    allowedHosts: ["food-processing-agent-2.onrender.com"],
    port: 10000,
    host: true,
  },
  server: {
    host: true,
  }
})