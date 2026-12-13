import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages: set VITE_BASE=/islantilaispaita/ (repo name) at build time.
// Default './' keeps asset URLs relative, which works for Pages and local preview.
const base = process.env.VITE_BASE || './'

export default defineConfig({
  base,
  plugins: [react()],
})
