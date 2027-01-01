// Netlify: link previews and the sitemap.
import { servePage } from '../../apps/web/server/hosted.ts';

export default (request: Request) => servePage(request, new URL(request.url).pathname);

export const config = {
  path: ['/materials/:slug', '/universities/:slug', '/colleges/:slug', '/sitemap.xml'],
};
