/* IndustryBridge · Supabase connection (public values only).
 * The publishable key is meant to be in the browser: what it can read or write is limited by Row Level Security.
 * Never put the secret / service_role key or the database password in this repo.
 * functions: where the server functions run, when that is not Supabase (nebius/README.md). */
window.IB_SUPABASE = {
  url: 'https://oedcwgsglchkxabybxqu.supabase.co',
  key: 'sb_publishable_mP3yXoJN5Mx6eofcLSK9-A_Rs6RHgS8',
  get functions() { return this.url + '/functions/v1'; },
};
