// Vercel: link previews and the sitemap. vercel.json sends those addresses here.
import { servePage } from '../apps/web/server/hosted.ts';

export default {
  fetch: (request: Request) =>
    servePage(
      request,
      `/${(new URL(request.url).searchParams.get('path') ?? '').replace(/^\/+/, '')}`,
    ),
};
