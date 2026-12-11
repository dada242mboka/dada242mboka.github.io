import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const interests = [
  { interest: "Musique", fr: "musique OR concert OR album", en: "music OR concert OR album" },
  { interest: "Voyage", fr: "voyage OR tourisme OR destination", en: "travel OR tourism OR destination" },
  { interest: "Cuisine", fr: "cuisine OR gastronomie OR recette", en: "food OR cooking OR recipe" },
  { interest: "Sport", fr: "sport OR football OR basketball", en: "sports OR football OR basketball" },
  { interest: "Cinéma", fr: "cinéma OR film OR série", en: "cinema OR movie OR series" },
  { interest: "Nature", fr: "nature OR environnement OR climat", en: "nature OR environment OR climate" },
  { interest: "Lecture", fr: "livre OR littérature OR roman", en: "book OR literature OR novel" },
  { interest: "Art", fr: "art OR exposition OR musée", en: "art OR exhibition OR museum" },
  { interest: "Jeux", fr: "jeu vidéo OR gaming OR esport", en: "video game OR gaming OR esports" },
  { interest: "Mode", fr: "mode OR fashion OR textile", en: "fashion OR style OR clothing" }
] as const;

const languages = ["fr", "en"] as const;
type Language = typeof languages[number];
type Interest = typeof interests[number]["interest"];
type Provider = "youtube" | "dailymotion" | null;

type NewsArticle = {
  interest: Interest;
  language: Language;
  title: string;
  description: string;
  image_url: string | null;
  source_avatar_url?: string | null;
  article_url: string;
  source_url: string | null;
  source_name: string;
  media_type: "article" | "video";
  video_provider: Provider;
  video_id: string | null;
  channel_id?: string | null;
  embed_url: string | null;
  published_at: string;
  expires_at: string;
};

type RssEntry = {
  title: string;
  description: string;
  imageUrl: string | null;
  articleUrl: string;
  publishedAt: string;
  categories: string;
};

type NewsJob = {
  provider: string;
  interest?: Interest;
  language?: Language;
  fetch: () => Promise<NewsArticle[]>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-news-refresh-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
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

function extractXmlTexts(xml: string, tagName: string) {
  const escapedTagName = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tags = xml.match(new RegExp(`<${escapedTagName}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${escapedTagName}\\s*>`, "gi")) || [];
  return tags.map(tag => extractXmlText(tag, tagName));
}

function extractXmlAttribute(xml: string, tagName: string, attributeName: string) {
  const escapedTagName = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tag = xml.match(new RegExp(`<${escapedTagName}\\b([^>]*)>`, "i"));
  if (!tag) return "";
  const attribute = tag[1].match(new RegExp(`\\b${attributeName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return attribute ? decodeXmlEntities(attribute[1] || attribute[2] || "") : "";
}

function extractDescriptionImage(item: string) {
  const match = item.match(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
  return match ? decodeXmlEntities(match[1] || match[2] || "") : "";
}

function parsePublishedDate(value: unknown, fallback = Date.now()) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value * 1000).toISOString();
  }
  if (typeof value === "string" && Number.isFinite(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return new Date(fallback).toISOString();
}

function xmlDate(value: string) {
  return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : new Date().toISOString();
}

function parseRssEntries(xml: string): RssEntry[] {
  const items = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item\s*>/gi) || [];
  return items.slice(0, 30).flatMap(item => {
    const title = extractXmlText(item, "title").trim().slice(0, 500);
    const articleUrl = validHttpUrl(extractXmlText(item, "link"));
    if (!title || !articleUrl) return [];

    const enclosureType = extractXmlAttribute(item, "enclosure", "type");
    const enclosureImage = enclosureType.toLowerCase().startsWith("image/")
      ? extractXmlAttribute(item, "enclosure", "url")
      : "";
    const mediaContentType = extractXmlAttribute(item, "media:content", "type");
    const mediaContentImage = mediaContentType.toLowerCase().startsWith("image/")
      ? extractXmlAttribute(item, "media:content", "url")
      : "";
    const imageUrl = validHttpUrl(
      extractXmlAttribute(item, "media:thumbnail", "url") ||
      mediaContentImage ||
      enclosureImage ||
      extractDescriptionImage(item)
    );
    return [{
      title,
      description: extractXmlText(item, "description").slice(0, 500),
      imageUrl,
      articleUrl,
      publishedAt: xmlDate(extractXmlText(item, "pubDate")),
      categories: extractXmlTexts(item, "category").join(" ")
    }];
  });
}

function normalizeSearchText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function rssEntryMatchesInterest(entry: RssEntry, topic: typeof interests[number], language: Language) {
  const content = normalizeSearchText(`${entry.categories} ${entry.title} ${entry.description}`);
  return topic[language].split(/\s+OR\s+/i).some(term => {
    const escapedTerm = normalizeSearchText(term.trim())
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\s+/g, "\\s+");
    return new RegExp(`(^|[^a-z0-9])${escapedTerm}($|[^a-z0-9])`).test(content);
  });
}

function rssArticles(
  xml: string,
  language: Language,
  sourceName: string,
  expiresAt: string
): NewsArticle[] {
  return parseRssEntries(xml).flatMap(entry =>
    interests.filter(topic => rssEntryMatchesInterest(entry, topic, language)).map(topic => ({
      interest: topic.interest,
      language,
      title: entry.title,
      description: entry.description,
      image_url: entry.imageUrl,
      source_avatar_url: null,
      article_url: entry.articleUrl,
      source_url: new URL(entry.articleUrl).origin,
      source_name: sourceName,
      media_type: "article",
      video_provider: null,
      video_id: null,
      embed_url: null,
      published_at: entry.publishedAt,
      expires_at: expiresAt
    }))
  );
}

function makeSearchUrl(base: string, parameters: Record<string, string>) {
  const url = new URL(base);
  Object.entries(parameters).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

async function fetchWithTimeout(url: string, label: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`${label} returned HTTP ${response.status}.`);
    return response;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchYouTubeChannelAvatars(channelIds: string[], apiKey: string) {
  const ids = Array.from(new Set(channelIds.filter(id => /^[A-Za-z0-9_-]+$/.test(id)))).slice(0, 50);
  if (!ids.length) return new Map<string, string>();
  const response = await fetchWithTimeout(
    makeSearchUrl("https://www.googleapis.com/youtube/v3/channels", {
      part: "snippet",
      id: ids.join(","),
      key: apiKey
    }),
    "YouTube channels API"
  );
  const result: unknown = await response.json();
  if (!isRecord(result) || !Array.isArray(result.items)) {
    throw new Error("YouTube channels API returned an unexpected response.");
  }
  const avatars = new Map<string, string>();
  result.items.forEach((value: unknown) => {
    if (!isRecord(value) || typeof value.id !== "string" || !isRecord(value.snippet)) return;
    const thumbnails = isRecord(value.snippet.thumbnails) ? value.snippet.thumbnails : {};
    const avatarUrl = ["high", "medium", "default"].map(size => {
      const thumbnail = isRecord(thumbnails[size]) ? thumbnails[size] : {};
      return validHttpUrl(thumbnail.url);
    }).find((url): url is string => Boolean(url));
    if (avatarUrl) avatars.set(value.id, avatarUrl);
  });
  return avatars;
}

async function fetchRssFeed(
  language: Language,
  feedUrl: string,
  sourceName: string,
  expiresAt: string
): Promise<NewsArticle[]> {
  const response = await fetchWithTimeout(feedUrl, `${sourceName} RSS`);
  return rssArticles(await response.text(), language, sourceName, expiresAt);
}

async function fetchDailymotion(
  interest: Interest,
  language: Language,
  query: string,
  expiresAt: string,
  playerId: string | null
): Promise<NewsArticle[]> {
  const search = query.split(/\s+OR\s+/i)[0].trim();
  const response = await fetchWithTimeout(
    makeSearchUrl("https://api.dailymotion.com/videos", {
      search,
      sort: "recent",
      limit: "10",
      explicit: "false",
      fields: "id,title,url,thumbnail_240_url,created_time,description"
    }),
    "Dailymotion API"
  );
  const result: unknown = await response.json();
  if (!isRecord(result) || !Array.isArray(result.list)) {
    throw new Error("Dailymotion returned an unexpected response.");
  }

  return result.list.flatMap((value: unknown) => {
    if (!isRecord(value)) return [];
    const video = value;
    const id = typeof video.id === "string" && /^[A-Za-z0-9_-]+$/.test(video.id) ? video.id : "";
    const title = typeof video.title === "string" ? video.title.trim().slice(0, 500) : "";
    const articleUrl = id ? `https://www.dailymotion.com/video/${id}` : validHttpUrl(video.url);
    if (!title || !id || !articleUrl) return [];
    return [{
      interest,
      language,
      title,
      description: typeof video.description === "string" ? video.description.slice(0, 2000) : "",
      image_url: validHttpUrl(video.thumbnail_240_url),
      source_avatar_url: null,
      article_url: articleUrl,
      source_url: "https://www.dailymotion.com",
      source_name: "Dailymotion",
      media_type: "video",
      video_provider: "dailymotion",
      video_id: id,
      embed_url: playerId ? `https://geo.dailymotion.com/player/${playerId}.html?video=${id}` : null,
      published_at: parsePublishedDate(video.created_time),
      expires_at: expiresAt
    }];
  });
}

async function fetchYouTube(
  interest: Interest,
  language: Language,
  query: string,
  expiresAt: string,
  apiKey: string
): Promise<NewsArticle[]> {
  const regionCode = language === "fr" ? "FR" : "US";
  const publishedAfter = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const response = await fetchWithTimeout(
    makeSearchUrl("https://www.googleapis.com/youtube/v3/search", {
      part: "snippet",
      type: "video",
      videoEmbeddable: "true",
      safeSearch: "strict",
      order: "date",
      maxResults: "10",
      q: query,
      regionCode,
      relevanceLanguage: language,
      publishedAfter,
      key: apiKey
    }),
    "YouTube Data API"
  );
  const result: unknown = await response.json();
  if (!isRecord(result) || !Array.isArray(result.items)) {
    throw new Error("YouTube returned an unexpected response.");
  }

  const articles: NewsArticle[] = result.items.flatMap((value: unknown) => {
    if (!isRecord(value) || !isRecord(value.id) || !isRecord(value.snippet)) return [];
    const item = value;
    const snippet = item.snippet;
    const id = item.id.videoId;
    const thumbnails = isRecord(snippet.thumbnails) ? snippet.thumbnails : {};
    const thumbnailUrl = ["maxres", "standard", "high", "medium", "default"]
      .map(size => {
        const thumbnail = isRecord(thumbnails[size]) ? thumbnails[size] : {};
        return validHttpUrl(thumbnail.url);
      })
      .find((url): url is string => Boolean(url)) || null;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]+$/.test(id) || typeof snippet.title !== "string") {
      return [];
    }
    return [{
      interest,
      language,
      title: snippet.title.trim().slice(0, 500),
      description: typeof snippet.description === "string" ? snippet.description.slice(0, 2000) : "",
      image_url: thumbnailUrl,
      source_avatar_url: null,
      article_url: `https://www.youtube.com/watch?v=${id}`,
      source_url: "https://www.youtube.com",
      source_name: typeof snippet.channelTitle === "string" && snippet.channelTitle.trim()
        ? snippet.channelTitle.trim().slice(0, 150)
        : "YouTube",
      media_type: "video",
      video_provider: "youtube",
      video_id: id,
      channel_id: typeof snippet.channelId === "string" ? snippet.channelId : null,
      embed_url: `https://www.youtube-nocookie.com/embed/${id}`,
      published_at: parsePublishedDate(snippet.publishedAt),
      expires_at: expiresAt
    }];
  });
  const channelIds = articles.map(article => article.channel_id || "").filter(Boolean);
  if (!channelIds.length) return articles.map(({ channel_id, ...article }) => article);
  try {
    const channelAvatars = await fetchYouTubeChannelAvatars(channelIds, apiKey);
    return articles.map(({ channel_id, ...article }) => ({
      ...article,
      source_avatar_url: channelAvatars.get(channel_id || "") || null
    }));
  } catch (error) {
    console.error("YouTube channel avatar lookup failed:", error);
    return articles.map(({ channel_id, ...article }) => article);
  }
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Use POST for this endpoint." }, 405);

  const refreshSecret = Deno.env.get("NEWS_REFRESH_SECRET");
  const providedSecret = request.headers.get("x-news-refresh-secret") || "";
  if (!refreshSecret || !constantTimeEqual(providedSecret, refreshSecret)) {
    return jsonResponse({ error: "Invalid refresh credentials." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Supabase Edge Function secrets are incomplete." }, 500);
  }

  let expiresAt: string;
  try {
    expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  } catch (error) {
    return jsonResponse({ error: `Could not calculate news expiry: ${String(error)}` }, 500);
  }

  const playerIdValue = Deno.env.get("DAILYMOTION_PLAYER_ID") || "";
  const playerId = /^[A-Za-z0-9_-]+$/.test(playerIdValue) ? playerIdValue : null;
  const youtubeApiKey = Deno.env.get("YOUTUBE_API_KEY") || "";
  const topics = interests.flatMap(topic => languages.map(language => ({
    interest: topic.interest,
    language,
    query: topic[language]
  })));
  const jobs: NewsJob[] = [];

  for (const topic of topics) {
    jobs.push({
      provider: "Dailymotion",
      interest: topic.interest,
      language: topic.language,
      fetch: () => fetchDailymotion(topic.interest, topic.language, topic.query, expiresAt, playerId)
    });
  }

  const rssFeeds = [
    { language: "fr", url: "https://www.france24.com/fr/rss", name: "France 24" },
    { language: "en", url: "https://www.france24.com/en/rss", name: "France 24" },
    { language: "fr", url: "https://www.rfi.fr/fr/rss", name: "RFI" },
    { language: "en", url: "https://www.rfi.fr/en/rss", name: "RFI" }
  ] as const;
  for (const feed of rssFeeds) {
    jobs.push({
      provider: `RSS ${feed.name} (${feed.language})`,
      fetch: () => fetchRssFeed(feed.language, feed.url, feed.name, expiresAt)
    });
  }

  const quarterHour = Math.floor(Date.now() / (15 * 60 * 1000));
  if (quarterHour % 2 === 0) {
    const halfHour = Math.floor(Date.now() / (30 * 60 * 1000));
    const youtubeTopic = topics[halfHour % topics.length];
    jobs.push({
      provider: "YouTube",
      interest: youtubeTopic.interest,
      language: youtubeTopic.language,
      fetch: () => youtubeApiKey
        ? fetchYouTube(youtubeTopic.interest, youtubeTopic.language, youtubeTopic.query, expiresAt, youtubeApiKey)
        : Promise.reject(new Error("YOUTUBE_API_KEY is not configured in Supabase."))
    });
  }

  const articles: NewsArticle[] = [];
  const sourceErrors: Array<{
    provider: string;
    interest?: Interest;
    language?: Language;
    message: string;
  }> = [];
  const concurrency = 8;
  for (let index = 0; index < jobs.length; index += concurrency) {
    await Promise.all(jobs.slice(index, index + concurrency).map(async job => {
      try {
        articles.push(...await job.fetch());
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        sourceErrors.push({
          provider: job.provider,
          interest: job.interest,
          language: job.language,
          message
        });
      }
    }));
  }

  if (articles.length) {
    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { error } = await serviceClient
      .from("news_articles")
      .upsert(articles, { onConflict: "interest,language,article_url" });
    if (error) {
      console.error("Could not save refreshed news:", error.message);
      return jsonResponse({ error: "Could not save refreshed news." }, 500);
    }
  }

  if (sourceErrors.length) {
    console.error("Some news sources failed:", JSON.stringify(sourceErrors));
  }
  if (!articles.length && sourceErrors.length) {
    return jsonResponse({ error: "All news sources failed.", sourceErrors }, 502);
  }

  return jsonResponse({
    refreshed: articles.length,
    youtubeRefreshed: jobs.some(job => job.provider === "YouTube"),
    sourceErrors
  });
});
