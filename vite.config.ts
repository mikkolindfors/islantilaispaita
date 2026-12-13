import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages project site: VITE_BASE=/islantilaispaita/ at production build.
// Default './' keeps asset URLs relative for local preview and other hosts.
const base = process.env.VITE_BASE || './'

export default defineConfig({
  base,
  plugins: [react()],
})
