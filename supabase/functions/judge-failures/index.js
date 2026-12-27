// Supabase Edge Function: the AI looks over the calculated failures of a plant.
// Switched off until the secret ANTHROPIC_API_KEY is set. Never run against the
// real API yet. The money is capped by prepaid credit without automatic top-up.
import Anthropic from '@anthropic-ai/sdk';
import { take, visitorOf } from '../read-drawing/limits.js';
import { handler } from './handler.js';
import { ask, MODEL } from './model.js';

const env = (name) => Deno.env.get(name)?.trim() || undefined;
const limit = (name, normal) => (/^\d{1,9}$/.test(env(name) ?? '') ? Number(env(name)) : normal);

const url = env('SUPABASE_URL') ?? '', secret = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}').default ?? env('SUPABASE_SERVICE_ROLE_KEY') ?? '';
// The same counter as for reading drawings: one daily limit for everything the AI does.
const limits = { perVisitor: limit('AI_READINGS_PER_VISITOR', 5), perDay: limit('AI_READINGS_PER_DAY', 10) };
const apiKey = env('ANTHROPIC_API_KEY'), model = env('AI_MODEL') ?? MODEL;
const client = apiKey ? new Anthropic({ apiKey, maxRetries: 1, logLevel: 'off' }) : undefined;

Deno.serve(handler({
  model,
  read: client && ((facts, signal, used) => ask(client, facts, { model, signal, used })),
  take: async (headers) => take(url, secret, await visitorOf(headers, secret), limits),
}));
