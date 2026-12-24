import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Where `apps/api/.env.example` makes the API listen. */
const api = 'http://127.0.0.1:3000'

export default defineConfig({
	plugins: [
		// The screens stay in one file: one loaded on demand is lost when the API stops, and the router then reloads the page.
		tanstackRouter({ target: 'react', autoCodeSplitting: false, tmpDir: 'node_modules/.tanstack' }),
		react(),
		tailwindcss(),
	],
	resolve: {
		alias: { '@root': fileURLToPath(new URL('../..', import.meta.url)) },
	},
	server: {
		// Matched by the start of the address: without the last slash, `/publish/` would take the `/publishing` screen.
		proxy: { '/trpc': api, '/auth': api, '/publish/': api },
	},
})
