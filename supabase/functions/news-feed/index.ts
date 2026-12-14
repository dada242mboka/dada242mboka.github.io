import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type NewsArticle = {
  title?: unknown;
  description?: unknown;
  image?: unknown;
  image_fallback?: unknown;
  source_avatar_url?: unknown;
  channel_id?: unknown;
  url?: unknown;
  source_url?: unknown;
  publishedAt?: unknown;
  source?: { name?: unknown };
  media_type?: unknown;
  video_provider?: unknown;
  video_id?: unknown;
  embed_url?: unknown;
  region_code?: unknown;
};

const interestQueries: Record<string, Record<string, string>> = {
  Musique: { fr: "musique OR concert OR album", en: "music OR concert OR album" },
  Voyage: { fr: "voyage OR tourisme OR destination", en: "travel OR tourism OR destination" },
  Cuisine: { fr: "cuisine OR gastronomie OR recette", en: "food OR cooking OR cuisine" },
  Sport: { fr: "sport OR football OR basketball", en: "sports OR football OR basketball" },
  Cinéma: { fr: '"cinéma" OR film OR "série"', en: "cinema OR movie OR film" },
  Nature: { fr: "nature OR environnement OR climat", en: "nature OR environment OR climate" },
  Lecture: { fr: 'livre OR "littérature" OR roman', en: "book OR literature OR novel" },
  Art: { fr: 'art OR exposition OR "musée"', en: "art OR exhibition OR museum" },
  Jeux: { fr: 'gaming OR "jeu vidéo" OR esport', en: 'gaming OR "video game" OR esports' },
  Mode: { fr: "mode OR fashion OR textile", en: "fashion OR style Or clothing" }
};

const youtubeCategoryIds: Record<string, string> = {
  Musique: "10",
  Voyage: "",
  Cuisine: "",
  Sport: "17",
  Cinéma: "1",
  Nature: "",
  Lecture: "",
  Art: "",
  Jeux: "20",
  Mode: ""
};

const rfiMusicFeedUrl = "https://www.rfi.fr/fr/musique/rss";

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

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function validHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function decodeXmlEntities(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code: string) => {
    const namedEntities: Record<string, string> = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'"
    };
    if (code[0] !== "#") return namedEntities[code.toLowerCase()] || entity;
    const codePoint = code[1].toLowerCase() === "x"
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff &&
      !(codePoint >= 0xd800 && codePoint <= 0xdfff)
      ? String.fromCodePoint(codePoint)
      : entity;
  });
}

function extractXmlText(xml: string, tagName: string) {
  const escapedTagName = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(new RegExp(`<${escapedTagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTagName}\\s*>`, "i"));
  if (!match) return "";
  const content = match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1");
  return decodeXmlEntities(content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

function extractXmlAttribute(xml: string, tagName: string, attributeName: string) {
  const escapedTagName = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tag = xml.match(new RegExp(`<${escapedTagName}\\b([^>]*)>`, "i"));
  if (!tag) return "";
  const attribute = tag[1].match(new RegExp(`\\b${attributeName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return attribute ? decodeXmlEntities(attribute[1] || attribute[2] || "") : "";
}

function parseRfiMusicFeed(xml: string): NewsArticle[] {
  const items = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item\s*>/gi) || [];
  return items.slice(0, 10).map(item => {
    const thumbnail = extractXmlAttribute(item, "media:thumbnail", "url");
    const enclosureType = extractXmlAttribute(item, "enclosure", "type");
    const enclosureImage = enclosureType.toLowerCase().startsWith("image/")
      ? extractXmlAttribute(item, "enclosure", "url")
      : "";
    return {
      title: extractXmlText(item, "title"),
      description: extractXmlText(item, "description"),
      image: thumbnail || enclosureImage,
      url: extractXmlText(item, "link"),
      publishedAt: extractXmlText(item, "pubDate"),
      source: { name: "RFI" },
      media_type: "article"
    };
  });
}

function getYouTubeThumbnail(videoId: string, thumbnails: any, excludedUrl = ""): string {
  const candidates = [
    thumbnails.maxres?.url,
    thumbnails.standard?.url,
    thumbnails.high?.url,
    thumbnails.medium?.url,
    thumbnails.default?.url
  ].map(validHttpUrl).filter((url): url is string => Boolean(url) && url !== excludedUrl);
  return candidates[0] || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function parseYouTubeItems(items: any[], regionCode: string, language: string): NewsArticle[] {
  return items.flatMap(item => {
    const snippet = item.snippet || {};
    const thumbnails = snippet.thumbnails || {};
    const videoId = item.id?.videoId || "";
    if (!youtubeVideoId(videoId)) return [];
    const hdThumbnail = getYouTubeThumbnail(videoId, thumbnails);
    const fallbackThumbnail = getYouTubeThumbnail(videoId, thumbnails, hdThumbnail);
    const publishedAt = snippet.publishedAt || new Date().toISOString();
    return [{
      title: snippet.title || "Vidéo YouTube",
      description: snippet.description ? snippet.description.slice(0, 2000) : "",
      image: hdThumbnail,
      image_fallback: fallbackThumbnail,
      channel_id: typeof snippet.channelId === "string" ? snippet.channelId : null,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      source_url: "https://www.youtube.com",
      publishedAt,
      source: { name: snippet.channelTitle || "YouTube" },
      media_type: "video",
      video_provider: "youtube",
      video_id: videoId,
      embed_url: `https://www.youtube-nocookie.com/embed/${videoId}`,
      region_code: regionCode,
      language
    }];
  });
}

async function fetchYouTubeJson(endpoint: string, parameters: URLSearchParams, apiKey: string) {
  parameters.set("key", apiKey);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${parameters}`, {
      signal: controller.signal
    });
    const result = await response.json();
    if (!response.ok) {
      const reason = result?.error?.errors?.[0]?.reason;
      throw new Error(`YouTube API returned HTTP ${response.status}${reason ? ` (${reason})` : ""}.`);
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchYouTubeChannelAvatars(channelIds: string[], apiKey: string) {
  const ids = Array.from(new Set(channelIds.filter(id => /^[A-Za-z0-9_-]+$/.test(id)))).slice(0, 50);
  if (!ids.length) return new Map<string, string>();
  const result = await fetchYouTubeJson("channels", new URLSearchParams({
    part: "snippet",
    id: ids.join(",")
  }), apiKey);
  const avatars = new Map<string, string>();
  (Array.isArray(result.items) ? result.items : []).forEach((item: any) => {
    const channelId = typeof item?.id === "string" ? item.id : "";
    const thumbnails = item?.snippet?.thumbnails || {};
    const avatarUrl = [thumbnails.high?.url, thumbnails.medium?.url, thumbnails.default?.url]
      .map(validHttpUrl)
      .find((url): url is string => Boolean(url));
    if (channelId && avatarUrl) avatars.set(channelId, avatarUrl);
  });
  return avatars;
}

function youtubeVideoId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{11}$/.test(value);
}

function parseYouTubeCount(value: unknown): number | null {
  const count = typeof value === "string" ? Number(value) : value;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
}

async function searchYouTubeVideos(query: string, language: string, apiKey: string) {
  const searchParameters = new URLSearchParams({
    part: "snippet",
    q: query,
    type: "video",
    videoEmbeddable: "true",
    safeSearch: "strict",
    order: "relevance",
    maxResults: "8",
    relevanceLanguage: language,
    regionCode: language === "fr" ? "FR" : "US"
  });
  const searchResult = await fetchYouTubeJson("search", searchParameters, apiKey);
  const videoIds = Array.isArray(searchResult.items)
    ? searchResult.items
      .map((item: any) => item?.id?.videoId)
      .filter(youtubeVideoId)
    : [];
  if (!videoIds.length) return [];

  const detailParameters = new URLSearchParams({
    part: "snippet,statistics",
    id: videoIds.join(",")
  });
  const detailResult = await fetchYouTubeJson("videos", detailParameters, apiKey);
  const videosById = new Map<string, any>(
    (Array.isArray(detailResult.items) ? detailResult.items : [])
      .filter((item: any) => youtubeVideoId(item?.id))
      .map((item: any) => [item.id, item])
  );

  return videoIds.flatMap(videoId => {
    const video = videosById.get(videoId);
    if (!video) return [];
    const snippet = video.snippet || {};
    const statistics = video.statistics || {};
    const thumbnailUrl = getYouTubeThumbnail(videoId, snippet.thumbnails || {});
    const thumbnailFallbackUrl = getYouTubeThumbnail(videoId, snippet.thumbnails || {}, thumbnailUrl);
    return [{
      id: videoId,
      title: typeof snippet.title === "string" ? snippet.title : "Vidéo YouTube",
      description: typeof snippet.description === "string" ? snippet.description.slice(0, 500) : "",
      channelTitle: typeof snippet.channelTitle === "string" ? snippet.channelTitle : "YouTube",
      publishedAt: typeof snippet.publishedAt === "string" ? snippet.publishedAt : "",
      thumbnailUrl,
      thumbnailFallbackUrl,
      likeCount: parseYouTubeCount(statistics.likeCount),
      commentCount: parseYouTubeCount(statistics.commentCount)
    }];
  });
}

async function fetchYouTubeComments(videoId: string, apiKey: string) {
  const parameters = new URLSearchParams({
    part: "snippet",
    videoId,
    order: "relevance",
    maxResults: "10",
    textFormat: "plainText"
  });
  let result;
  try {
    result = await fetchYouTubeJson("commentThreads", parameters, apiKey);
  } catch (error) {
    if (error instanceof Error && error.message.includes("(commentsDisabled)")) {
      return { comments: [], commentsDisabled: true };
    }
    throw error;
  }
  const comments = Array.isArray(result.items)
    ? result.items.flatMap((item: any) => {
      const snippet = item?.snippet?.topLevelComment?.snippet;
      if (!snippet || typeof snippet.textDisplay !== "string") return [];
      return [{
        author: typeof snippet.authorDisplayName === "string" ? snippet.authorDisplayName : "YouTube",
        text: snippet.textDisplay.slice(0, 1000),
        likeCount: parseYouTubeCount(snippet.likeCount),
        publishedAt: typeof snippet.publishedAt === "string" ? snippet.publishedAt : ""
      }];
    })
    : [];
  return { comments, commentsDisabled: false };
}

async function fetchYouTubeStatistics(videoIds: string[], apiKey: string) {
  const parameters = new URLSearchParams({
    part: "statistics",
    id: videoIds.join(",")
  });
  const result = await fetchYouTubeJson("videos", parameters, apiKey);
  const statistics: Record<string, { likeCount: number | null; commentCount: number | null }> = {};
  (Array.isArray(result.items) ? result.items : []).forEach((item: any) => {
    if (!youtubeVideoId(item?.id)) return;
    statistics[item.id] = {
      likeCount: parseYouTubeCount(item.statistics?.likeCount),
      commentCount: parseYouTubeCount(item.statistics?.commentCount)
    };
  });
  return statistics;
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Use POST for this endpoint." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization) return jsonResponse({ error: "Authentication required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const gnewsApiKey = Deno.env.get("GNEWS_API_KEY");
  const youtubeApiKey = Deno.env.get("YOUTUBE_API_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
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
  const requestBody = parsedBody as Record<string, unknown>;
  const searchQuery = typeof requestBody.query === "string" ? requestBody.query.trim() : "";
  const commentsVideoId = typeof requestBody.commentVideoId === "string"
    ? requestBody.commentVideoId
    : "";
  const requestedOffset = requestBody.offset === undefined ? 0 : requestBody.offset;
  const requestedPageSize = requestBody.pageSize === undefined ? 8 : requestBody.pageSize;
  const refreshFeed = requestBody.refresh !== false;
  if (searchQuery.length > 120) {
    return jsonResponse({ error: "Search queries must be 120 characters or fewer." }, 400);
  }
  if (typeof requestedOffset !== "number" || !Number.isSafeInteger(requestedOffset) || requestedOffset < 0) {
    return jsonResponse({ error: "Feed offsets must be non-negative integers." }, 400);
  }
  if (typeof requestedPageSize !== "number" || !Number.isSafeInteger(requestedPageSize) || requestedPageSize < 1 || requestedPageSize > 24) {
    return jsonResponse({ error: "Feed page size must be an integer between 1 and 24." }, 400);
  }
  if (requestBody.refresh !== undefined && typeof requestBody.refresh !== "boolean") {
    return jsonResponse({ error: "The refresh option must be a boolean." }, 400);
  }
  const feedOffset = requestedOffset;
  const pageSize = requestedPageSize;
  if (commentsVideoId && !youtubeVideoId(commentsVideoId)) {
    return jsonResponse({ error: "Invalid YouTube video ID." }, 400);
  }
  if (searchQuery && commentsVideoId) {
    return jsonResponse({ error: "Choose either a search query or a video ID." }, 400);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse({ error: "Your Munu session is invalid or expired." }, 401);
  }

  if (searchQuery || commentsVideoId) {
    if (!youtubeApiKey) {
      return jsonResponse({ error: "YouTube search is not configured in Supabase." }, 503);
    }
    try {
      if (commentsVideoId) {
        return jsonResponse(await fetchYouTubeComments(commentsVideoId, youtubeApiKey));
      }
      return jsonResponse({ videos: await searchYouTubeVideos(searchQuery, language, youtubeApiKey) });
    } catch (error) {
      return jsonResponse({ error: errorText(error) }, 502);
    }
  }

  const { data: profile, error: profileError } = await userClient
    .from("profiles")
    .select("interests")
    .eq("id", userData.user.id)
    .single();
  if (profileError) return jsonResponse({ error: `Could not read profile interests: ${profileError.message}` }, 500);

  const interests = Array.from(new Set(
    (Array.isArray(profile.interests) ? profile.interests : [])
      .filter((interest: unknown): interest is string =>
        typeof interest === "string" && Object.prototype.hasOwnProperty.call(interestQueries, interest))
  ));
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const refreshErrors: Array<{ interest: string; message: string }> = [];
  const refreshPendingInterests: string[] = [];

  async function refreshInterest(interest: string) {
    const { data: refreshToken, error: claimError } = await userClient.rpc("claim_news_refresh", {
      p_interest: interest,
      p_language: language
    });
    if (claimError) {
      refreshErrors.push({ interest, message: claimError.message });
      return;
    }
    if (!refreshToken) {
      refreshPendingInterests.push(interest);
      return;
    }

    try {
      let sourceArticles: NewsArticle[] = [];

      // --- YouTube Data API v3 (primary source, France + United States) ---
      if (youtubeApiKey) {
        const regionCodes = language === "fr" ? ["FR", "US"] : ["US", "FR"];
        const relevanceLanguage = language === "fr" ? "fr" : "en";
        const query = interestQueries[interest][language];
        const categoryId = youtubeCategoryIds[interest] || "";

        // On fetch depuis les deux régions pour diversifier le contenu
        for (const regionCode of regionCodes) {
          try {
            const ytParams = new URLSearchParams({
              part: "snippet",
              q: query,
              type: "video",
              regionCode,
              relevanceLanguage,
              maxResults: "8",
              order: "date",
              key: youtubeApiKey
            });
            if (categoryId) ytParams.set("videoCategoryId", categoryId);

            const ytResponse = await fetch(`https://www.googleapis.com/youtube/v3/search?${ytParams.toString()}`);
            if (!ytResponse.ok) {
              throw new Error(`YouTube API returned HTTP ${ytResponse.status} for ${regionCode}`);
            }
            const ytResult = await ytResponse.json();
            const items = ytResult.items || [];
            if (items.length) {
              sourceArticles = sourceArticles.concat(parseYouTubeItems(items, regionCode, language));
            }
          } catch (ytErr) {
            console.error(`YouTube fetch failed for ${regionCode}:`, ytErr);
          }
        }
      }

      const channelIds = sourceArticles
        .map(article => typeof article.channel_id === "string" ? article.channel_id : "")
        .filter(Boolean);
      if (youtubeApiKey && channelIds.length) {
        try {
          const channelAvatars = await fetchYouTubeChannelAvatars(channelIds, youtubeApiKey);
          sourceArticles = sourceArticles.map(article => ({
            ...article,
            source_avatar_url: channelAvatars.get(String(article.channel_id || "")) || null
          }));
        } catch (error) {
          console.error(`YouTube channel avatar lookup failed for ${interest}:`, error);
        }
      }

      // --- GNews fallback (articles) ---
      if (!sourceArticles.length) {
        if (interest === "Musique" && language === "fr") {
          const response = await fetch(rfiMusicFeedUrl);
          if (!response.ok) throw new Error(`RFI returned HTTP ${response.status}.`);
          sourceArticles = parseRfiMusicFeed(await response.text());
          if (!sourceArticles.length) throw new Error("RFI returned an unexpected RSS feed.");
        } else {
          if (!gnewsApiKey) throw new Error("GNEWS_API_KEY is not configured in Supabase.");
          const parameters = new URLSearchParams({
            q: interestQueries[interest][language],
            lang: language,
            max: "10",
            sortby: "publishedAt",
            from: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
            apikey: gnewsApiKey
          });
          const response = await fetch(`https://gnews.io/api/v4/search?${parameters.toString()}`);
          if (!response.ok) throw new Error(`GNews returned HTTP ${response.status}.`);
          const result = await response.json();
          if (!Array.isArray(result.articles)) throw new Error("GNews returned an unexpected response.");
          sourceArticles = result.articles as NewsArticle[];
          sourceArticles = sourceArticles.map(a => ({ ...a, media_type: "article" }));
        }
      }

      if (!sourceArticles.length) {
        throw new Error(`No content found for ${interest}`);
      }

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const articles = sourceArticles.flatMap(article => {
        const title = typeof article.title === "string" ? article.title.trim().slice(0, 500) : "";
        const articleUrl = validHttpUrl(article.url);
        if (!title || !articleUrl) return [];
        const publishedAt = typeof article.publishedAt === "string" && Number.isFinite(Date.parse(article.publishedAt))
          ? new Date(article.publishedAt).toISOString()
          : new Date().toISOString();
        const sourceName = typeof article.source?.name === "string" ? article.source.name.trim().slice(0, 150) : "Source";
        return [{
          interest,
          language,
          title,
          description: typeof article.description === "string" ? article.description.slice(0, 2000) : "",
          image_url: validHttpUrl(article.image) || validHttpUrl(article.image_fallback),
          image_fallback: validHttpUrl(article.image_fallback),
          article_url: articleUrl,
          source_url: validHttpUrl(article.source_url) || validHttpUrl(articleUrl ? new URL(articleUrl).origin : null),
          source_name: sourceName || "Source",
          source_avatar_url: validHttpUrl(article.source_avatar_url),
          published_at: publishedAt,
          expires_at: expiresAt,
          media_type: article.media_type === "video" ? "video" : "article",
          video_provider: article.video_provider === "youtube" || article.video_provider === "dailymotion"
            ? article.video_provider
            : null,
          video_id: article.video_id || null,
          embed_url: validHttpUrl(article.embed_url),
          region_code: article.region_code || null
        }];
      });
      if (interest === "Musique" && language === "fr" && !articles.length) {
        throw new Error("RFI returned no usable music articles.");
      }

      if (articles.length) {
        const { error: saveError } = await serviceClient
          .from("news_articles")
          .upsert(articles, { onConflict: "interest,language,article_url" });
        if (saveError) throw new Error(`Could not save news articles: ${saveError.message}`);
      }

      const { error: finishError } = await userClient.rpc("finish_news_refresh", {
        p_interest: interest,
        p_language: language,
        p_refresh_token: refreshToken,
        p_success: true
      });
      if (finishError) throw new Error(finishError.message);
    } catch (error) {
      const { error: releaseError } = await userClient.rpc("finish_news_refresh", {
        p_interest: interest,
        p_language: language,
        p_refresh_token: refreshToken,
        p_success: false
      });
      const message = errorText(error);
      refreshErrors.push({
        interest,
        message: releaseError ? `${message} Lock release failed: ${releaseError.message}` : message
      });
    }
  }

  if (refreshFeed && feedOffset === 0) {
    for (let index = 0; index < interests.length; index += 3) {
      await Promise.all(interests.slice(index, index + 3).map(refreshInterest));
    }
  }

  const { data: articles, error: feedError } = await userClient.rpc("get_my_news_feed", {
    p_language: language,
    p_limit: pageSize,
    p_offset: feedOffset
  });
  if (feedError) return jsonResponse({ error: `Could not load news feed: ${feedError.message}` }, 500);

  const youtubeVideoIds = Array.from(new Set(
    (articles || [])
      .filter((article: any) =>
        (article.video_provider === "youtube" || String(article.source_name || "").toLowerCase().includes("youtube")) &&
        youtubeVideoId(article.video_id)
      )
      .map((article: any) => article.video_id as string)
  )).slice(0, 50);
  let youtubeStats: Record<string, { likeCount: number | null; commentCount: number | null }> = {};
  if (youtubeVideoIds.length && youtubeApiKey) {
    try {
      youtubeStats = await fetchYouTubeStatistics(youtubeVideoIds, youtubeApiKey);
    } catch (error) {
      refreshErrors.push({ interest: "YouTube", message: errorText(error) });
    }
  } else if (youtubeVideoIds.length) {
    refreshErrors.push({ interest: "YouTube", message: "YOUTUBE_API_KEY is not configured in Supabase." });
  }

  return jsonResponse({
    articles: articles || [],
    youtubeStats,
    interests,
    refreshErrors,
    refreshPendingInterests
  });
});
