import { createClient } from '@supabase/supabase-js';

export function createSupabasePlanStore({ url, publishableKey }) {
  if (!url || !publishableKey) {
    throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required.');
  }

  function clientFor(accessToken) {
    return createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : {},
      },
    });
  }

  return {
    async getPlan(userId, year, month, accessToken) {
      const client = clientFor(accessToken);
      const { data, error } = await client
        .from('monthly_plans')
        .select('data,updated_at')
        .eq('user_id', userId)
        .eq('year', year)
        .eq('month', month)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return { data: data.data, updatedAt: data.updated_at };
    },

    async savePlan(userId, year, month, data, nowIso, accessToken) {
      const client = clientFor(accessToken);
      const { error } = await client
        .from('monthly_plans')
        .upsert(
          {
            user_id: userId,
            year,
            month,
            data,
          },
          { onConflict: 'user_id,year,month' },
        );
      if (error) throw error;
      return { data, updatedAt: nowIso };
    },

    close() {},
  };
}
