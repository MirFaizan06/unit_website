import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { securityHeaders } from './server/headers.ts';
import { parseEnv } from './src/lib/env.ts';

// Vercel and Netlify know the address of the site, so it only has to be set to override theirs.
const hosted = process.env['VERCEL_PROJECT_PRODUCTION_URL'];
const known = hosted
  ? `https://${hosted}`
  : process.env['NETLIFY']
    ? process.env['URL']
    : undefined;
if (known) process.env['VITE_APP_URL'] ||= known;

/** Says which servers the built app may talk to. Anything else, such as an injected script
 * sending data away, is blocked by the browser.
 *
 * With ads on, any https address may load scripts, frames and pictures: Google's ads come from
 * addresses that change, and Google publishes no fixed list. Scripts written into the page
 * itself stay blocked. */
function contentSecurityPolicy(env: Record<string, string>) {
  const origins = [env['VITE_SUPABASE_URL'], env['VITE_R2_WORKER_BASE_URL']].flatMap((url) =>
    url ? [new URL(url).origin] : [],
  );
  const ads = env['VITE_AD_UNIT_PATH'] ? ' https:' : '';
  return [
    `default-src 'self'`,
    ...(ads ? [`script-src 'self'${ads}`, `frame-src 'self'${ads}`] : []),
    // The dialog component adds a style element of its own.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data:${ads}`,
    `connect-src ${["'self'", ...new Set(origins), 'https://*.r2.cloudflarestorage.com'].join(' ')}${ads}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
  ].join('; ');
}

function security(mode: string): Plugin {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');
  const appUrl = (env['VITE_APP_URL'] ?? '').replace(/\/$/, '');
  return {
    name: 'security-headers',
    apply: 'build',
    // A wrong setting stops the build with an explanation, instead of publishing a blank page.
    buildStart() {
      const settings = parseEnv(env);
      if (!process.env['VERCEL'] && !process.env['NETLIFY']) return;
      const missing = (['VITE_SUPABASE_URL', 'VITE_R2_WORKER_BASE_URL'] as const).filter(
        (name) => !settings[name],
      );
      if (missing.length > 0) {
        throw new Error(
          `Add these environment variables, then deploy again: ${missing.join(', ')}`,
        );
      }
    },
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(env) },
        injectTo: 'head-prepend',
      },
    ],
    generateBundle() {
      const lines = Object.entries(securityHeaders).map(([name, value]) => `  ${name}: ${value}`);
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: `/*\n${lines.join('\n')}\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
      });
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nDisallow: /admin\nDisallow: /people/\n${appUrl ? `Sitemap: ${appUrl}/sitemap.xml\n` : ''}`,
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), security(mode)],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    // Small fonts and pictures stay separate files; built in, the security policy blocks them.
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        // Libraries change less often than the app, so returning visitors keep them cached.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    testTimeout: 30_000,
  },
}));
