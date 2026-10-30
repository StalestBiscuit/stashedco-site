import { handle } from '../../shop/src/app.js';
export const onRequest = ctx => handle(ctx.request, ctx.env, ctx);
