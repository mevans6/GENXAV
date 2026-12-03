import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: Promise<SupabaseClient> | undefined;
export function adminAuth() {
  if (!client) client = fetch('/api/consulting/public-config').then(async response => {
    const config = await response.json();
    if (!response.ok || !config.url || !config.key) throw Error('Administrator sign-in is not configured.');
    return createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }).catch(error => { client = undefined; throw error; });
  return client;
}

export function takeRecoveryToken(location: Pick<Location, 'hash' | 'pathname' | 'search'>, history: Pick<History, 'replaceState'>) {
  const hash = new URLSearchParams(location.hash.slice(1));
  const token = hash.get('recovery') || '';
  const invalid = hash.has('error') || hash.has('error_description');
  if (token || invalid) history.replaceState(null, '', location.pathname + location.search);
  return { token, invalid };
}

export function passwordError(password: string, confirmation: string) {
  if (password.length < 12) return 'Use at least 12 characters for your new password.';
  if (password !== confirmation) return 'The passwords do not match.';
  return '';
}
