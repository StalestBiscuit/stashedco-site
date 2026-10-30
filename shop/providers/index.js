import * as stripe from './stripe.js';
export function provider(env) {
  if (env.PROVIDER === 'stripe') return { adapter: stripe, webhookSecret: env.STRIPE_WEBHOOK_SECRET };
  throw new Error('no payment provider configured');
}
