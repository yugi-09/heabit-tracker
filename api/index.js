import { createApp } from '../src/application.js';
import { createSupabasePlanStore } from '../src/supabase-plan-store.js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const planStore = createSupabasePlanStore({
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
});

const app = createApp({
  store: planStore,
  supabaseUrl,
  supabasePublishableKey,
});

export default function handler(req, res) {
  app.server.emit('request', req, res);
}
