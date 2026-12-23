// Supabase Edge Function: reads the picture of a drawing with the Claude API.
// Switched off until the secret ANTHROPIC_API_KEY is set, see docs/SETUP_KI.md.
import Anthropic from '@anthropic-ai/sdk';
import { handler } from './handler.js';
import { take, visitorOf } from './limits.js';
import { ask, MODEL } from './model.js';

const env = (name) => Deno.env.get(name)?.trim() || undefined;
// A limit has to be a whole number. Anything else counts as the default, never as "no limit".
const limit = (name, normal) => (/^\d{1,9}$/.test(env(name) ?? '') ? Number(env(name)) : normal);

const url = env('SUPABASE_URL') ?? '', secret = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}').default ?? env('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const limits = { perVisitor: limit('AI_READINGS_PER_VISITOR', 5), perDay: limit('AI_READINGS_PER_DAY', 10) };
const apiKey = env('ANTHROPIC_API_KEY'), model = env('AI_MODEL') ?? MODEL;
// logLevel: the SDK would write damaged answers, and with them parts of the drawing, into the logs.
const client = apiKey ? new Anthropic({ apiKey, maxRetries: 1, logLevel: 'off' }) : undefined;

Deno.serve(handler({
  model,
  read: client && ((type, data, signal, used) => ask(client, type, data, { model, signal, used })),
  take: async (headers) => take(url, secret, await visitorOf(headers, secret), limits),
  seconds: Math.min(limit('AI_SECONDS', 130), 390), // Supabase stops a function after 150 on the free plan, after 400 on the paid one
}));
