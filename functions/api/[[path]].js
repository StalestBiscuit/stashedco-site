// Cloudflare Pages Function catch-all: every /api/* request goes to the shop Worker module (same origin, no CORS).
// The module lives in brand/shop/worker; build-deploy.sh copies it to shop/ next to functions/ in the deploy repo.
import { handle } from '../../shop/src/app.js';
export const onRequest = ctx => handle(ctx.request, ctx.env, ctx);
