import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type ExpiredMedia = {
  bucket_id: string;
  object_path: string;
  media_type: "avatar" | "photo_post" | "reel";
  record_id: string | null;
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });

async function removeObjects(
  supabase: ReturnType<typeof createClient>,
  bucket: string,
  paths: string[]
) {
  const uniquePaths = [...new Set(paths)];
  for (let index = 0; index < uniquePaths.length; index += 100) {
    const { error } = await supabase.storage
      .from(bucket)
      .remove(uniquePaths.slice(index, index + 100));
    if (error) throw new Error(`Could not remove expired ${bucket} objects: ${error.message}`);
  }
  return uniquePaths.length;
}

Deno.serve(async request => {
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Media expiration is missing Supabase server credentials.");
    return jsonResponse({ error: "Media expiration is not configured." }, 500);
  }
  if (request.headers.get("apikey") !== serviceRoleKey) {
    return jsonResponse({ error: "Unauthorized." }, 401);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data, error } = await supabase.rpc("get_expired_media", { p_now: new Date().toISOString() });
  if (error) {
    console.error("Could not list expired media:", error.message);
    return jsonResponse({ error: "Could not list expired media." }, 500);
  }

  const expiredMedia = (data || []) as ExpiredMedia[];
  if (!expiredMedia.length) {
    return jsonResponse({ removed: { avatars: 0, photos: 0, reels: 0 } });
  }

  const pathsFor = (bucket: string) =>
    expiredMedia.filter(media => media.bucket_id === bucket).map(media => media.object_path);
  const avatarPaths = [...new Set(pathsFor("munu-avatars"))];
  const photoPaths = pathsFor("munu-photo-posts");
  const reelPaths = pathsFor("munu-reels");
  const recordIdsFor = (mediaType: "photo_post" | "reel") => [...new Set(expiredMedia
    .filter(media => media.media_type === mediaType)
    .map(media => media.record_id)
    .filter((id): id is string => id !== null))];
  const photoIds = recordIdsFor("photo_post");
  const reelIds = recordIdsFor("reel");

  try {
    for (let index = 0; index < avatarPaths.length; index += 100) {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ avatar_url: null, avatar_type: "avatar", updated_at: new Date().toISOString() })
        .eq("avatar_type", "image")
        .in("avatar_url", avatarPaths.slice(index, index + 100));
      if (profileError) throw new Error(`Could not reset expired profile photos: ${profileError.message}`);
    }

    const [removedAvatars, removedPhotos, removedReels] = await Promise.all([
      removeObjects(supabase, "munu-avatars", avatarPaths),
      removeObjects(supabase, "munu-photo-posts", photoPaths),
      removeObjects(supabase, "munu-reels", reelPaths)
    ]);

    for (let index = 0; index < photoIds.length; index += 100) {
      const { error: deleteError } = await supabase
        .from("photo_posts")
        .delete()
        .in("id", photoIds.slice(index, index + 100));
      if (deleteError) throw new Error(`Could not delete expired photo posts: ${deleteError.message}`);
    }
    for (let index = 0; index < reelIds.length; index += 100) {
      const { error: deleteError } = await supabase
        .from("reels")
        .delete()
        .in("id", reelIds.slice(index, index + 100));
      if (deleteError) throw new Error(`Could not delete expired reels: ${deleteError.message}`);
    }

    return jsonResponse({
      removed: { avatars: removedAvatars, photos: removedPhotos, reels: removedReels }
    });
  } catch (cleanupError) {
    const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
    console.error("Media expiration failed:", message);
    return jsonResponse({ error: "Media expiration failed." }, 500);
  }
});
