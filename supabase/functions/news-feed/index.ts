import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Use POST for this endpoint." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization) return jsonResponse({ error: "Authentication required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) {
    return jsonResponse({ error: "Supabase Edge Function secrets are incomplete." }, 500);
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return jsonResponse({ error: "Request body must be a JSON object." }, 400);
  }
  const language = (parsedBody as Record<string, unknown>).language;
  if (language !== "fr" && language !== "en") {
    return jsonResponse({ error: "Language must be fr or en." }, 400);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse({ error: "Your Munu session is invalid or expired." }, 401);
  }

  const { data: profile, error: profileError } = await userClient
    .from("profiles")
    .select("interests")
    .eq("id", userData.user.id)
    .single();
  if (profileError) return jsonResponse({ error: `Could not read profile interests: ${profileError.message}` }, 500);

  const validInterests = new Set([
    "Musique", "Voyage", "Cuisine", "Sport", "Cinéma",
    "Nature", "Lecture", "Art", "Jeux", "Mode"
  ]);
  const interests = Array.from(new Set(
    (Array.isArray(profile.interests) ? profile.interests : [])
      .filter((interest: unknown): interest is string =>
        typeof interest === "string" && validInterests.has(interest))
  ));
  const { data: articles, error: feedError } = await userClient.rpc("get_my_news_feed", {
    p_language: language,
    p_limit: 100
  });
  if (feedError) return jsonResponse({ error: `Could not load news feed: ${feedError.message}` }, 500);

  return jsonResponse({
    articles: articles || [],
    interests,
    refreshErrors: []
  });
});
