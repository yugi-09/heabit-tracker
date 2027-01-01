import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

let clientPromise;

export function getSupabase() {
  if (!clientPromise) {
    clientPromise = fetch('/api/config', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || 'Authentication is not configured.');
        return createClient(data.url, data.publishableKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            flowType: 'implicit',
          },
        });
      });
  }
  return clientPromise;
}
