import { defineConfig, loadEnv, type ViteDevServer, type PreviewServer } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
function policyRoutes(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((request, _response, next) => {
    const url = new URL(request.url || '/', 'http://localhost');
    if (['/privacy','/terms'].includes(url.pathname)) request.url = url.pathname + '.html' + url.search;
    next();
  });
}
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    root: 'web', plugins: [react(), {name:'relay-policy-routes',configureServer:policyRoutes,configurePreviewServer:policyRoutes}, {
      name: 'relay-service-worker-version',
      async writeBundle(_options, bundle) {
        const version = createHash('sha256').update(Object.keys(bundle).sort().join('\n')).digest('hex').slice(0, 16);
        const filename = path.resolve('web-dist/sw.js');
        await writeFile(filename, (await readFile(filename, 'utf8')).replace('__BUILD_ID__', version));
      }
    }], base: '/',
    define: { 'import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID': JSON.stringify(env.VITE_GOOGLE_WEB_CLIENT_ID || '') },
    server: { host: 'localhost', port: 5174, strictPort: true, fs: { allow: [process.cwd()] } },
    preview: { host: 'localhost', port: 5174, strictPort: true },
    build: { outDir: '../web-dist', emptyOutDir: true }
  };
});
