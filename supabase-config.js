window.munuSupabase = window.supabase.createClient(
  "https://betxljlgujauenqujrje.supabase.co",
  "sb_publishable_R9qxF-oHu1GymU3gd-wMcQ_jWVyxuXs",
  {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true
    }
  }
);
