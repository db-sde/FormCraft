/**
 * Media from a link, as a content block under a question's title or on
 * an ending (P1 spec 13): posts and players from 17 services.
 *
 * A link is stored as a provider and an id, never the pasted URL, so a
 * form can only ever frame each service's own embed address. The same
 * parser runs in the builder (instant feedback) and in the schema
 * (every save, the API included). Short links (vm.tiktok.com, spoti.fi,
 * on.soundcloud.com, pin.it, fb.watch) and Bluesky handles are resolved
 * on the server when the link is added (embeds-server.ts).
 */

import type { FormSchemaV1 } from "./schema/v1";

export const EMBED_PROVIDERS = [
  "youtube",
  "vimeo",
  "loom",
  "tiktok",
  "twitch",
  "spotify",
  "soundcloud",
  "applemusic",
  "applepodcasts",
  "x",
  "instagram",
  "facebook",
  "linkedin",
  "threads",
  "bluesky",
  "reddit",
  "pinterest",
] as const;
export type EmbedProvider = (typeof EMBED_PROVIDERS)[number];
export type EmbedKind = "video" | "audio" | "post";

export const EMBED_UNSUPPORTED = "We can't show links from this site yet.";

export type ParsedEmbed = {
  provider: EmbedProvider;
  embedId: string;
  kind: EmbedKind;
  /** Tall players and posts (TikTok, Reels, Shorts) are 9:16. */
  aspect: "16:9" | "9:16" | null;
};

/** A link the server must follow first: a short link, or a Bluesky
 * handle that becomes its account's id. */
export type PendingEmbed = { provider: EmbedProvider; pending: "short_link" | "handle" };

type Spec = {
  name: string;
  kind: EmbedKind;
  /** What a post is called on the facade's button. */
  noun: string;
  /** The id's form, checked on every save. */
  id: RegExp;
};

export const EMBED_SPECS: Record<EmbedProvider, Spec> = {
  youtube: {
    name: "YouTube",
    kind: "video",
    noun: "video",
    id: /^[A-Za-z0-9_-]{11}(?:~s)?$/,
  },
  vimeo: {
    name: "Vimeo",
    kind: "video",
    noun: "video",
    id: /^\d{1,12}(?:~[a-zA-Z0-9]{1,40})?$/,
  },
  loom: { name: "Loom", kind: "video", noun: "video", id: /^[a-f0-9]{32}$/ },
  tiktok: { name: "TikTok", kind: "video", noun: "video", id: /^\d{8,25}$/ },
  twitch: {
    name: "Twitch",
    kind: "video",
    noun: "stream",
    id: /^(?:video:\d{1,15}|clip:[A-Za-z0-9_-]{1,100}|channel:[A-Za-z0-9_]{3,25})$/,
  },
  spotify: {
    name: "Spotify",
    kind: "audio",
    noun: "audio",
    id: /^(?:track|album|playlist|episode|show|artist):[A-Za-z0-9]{22}$/,
  },
  soundcloud: {
    name: "SoundCloud",
    kind: "audio",
    noun: "audio",
    id: /^[a-z0-9_-]{1,100}\/(?:sets\/)?[a-z0-9_-]{1,200}$/,
  },
  applemusic: {
    name: "Apple Music",
    kind: "audio",
    noun: "audio",
    id: /^[a-z]{2}\/(?:album|playlist|song|music-video)\/[a-z0-9-]{0,150}\/?(?:pl\.)?[A-Za-z0-9.-]{1,60}(?:\?i=\d{1,15})?$/,
  },
  applepodcasts: {
    name: "Apple Podcasts",
    kind: "audio",
    noun: "episode",
    id: /^[a-z]{2}\/podcast\/[a-z0-9-]{0,150}\/?id\d{1,15}(?:\?i=\d{1,15})?$/,
  },
  x: { name: "X", kind: "post", noun: "post", id: /^[A-Za-z0-9_]{1,15}\/\d{5,25}$/ },
  instagram: {
    name: "Instagram",
    kind: "post",
    noun: "post",
    id: /^(?:p|reel|tv)\/[A-Za-z0-9_-]{5,40}$/,
  },
  facebook: {
    name: "Facebook",
    kind: "post",
    noun: "post",
    id: /^(?:post:[A-Za-z0-9.]{1,80}\/\d{5,30}|video:\d{5,30}|reel:\d{5,30})$/,
  },
  linkedin: {
    name: "LinkedIn",
    kind: "post",
    noun: "post",
    id: /^(?:activity|share|ugcPost):\d{10,25}$/,
  },
  threads: {
    name: "Threads",
    kind: "post",
    noun: "post",
    id: /^[A-Za-z0-9._]{1,30}\/[A-Za-z0-9_-]{5,40}$/,
  },
  bluesky: {
    name: "Bluesky",
    kind: "post",
    noun: "post",
    id: /^did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]{1,100})\/[a-z2-7]{10,20}$/,
  },
  reddit: {
    name: "Reddit",
    kind: "post",
    noun: "post",
    id: /^[A-Za-z0-9_]{2,21}\/[a-z0-9]{4,12}$/,
  },
  pinterest: { name: "Pinterest", kind: "post", noun: "pin", id: /^\d{5,25}$/ },
};

export function embedName(provider: EmbedProvider): string {
  return EMBED_SPECS[provider].name;
}

export function validEmbedId(provider: EmbedProvider, embedId: string): boolean {
  return embedId.length <= 300 && EMBED_SPECS[provider]?.id.test(embedId) === true;
}

/** Hosts a published form may frame for a content block (CSP frame-src
 * on form pages only). YouTube, Vimeo and Loom are already allowed. */
export const EMBED_FRAME_ORIGINS = [
  "https://www.tiktok.com",
  "https://player.twitch.tv",
  "https://clips.twitch.tv",
  "https://open.spotify.com",
  "https://w.soundcloud.com",
  "https://embed.music.apple.com",
  "https://embed.podcasts.apple.com",
  "https://platform.twitter.com",
  "https://www.instagram.com",
  "https://www.facebook.com",
  "https://www.linkedin.com",
  "https://www.threads.net",
  "https://embed.bsky.app",
  "https://embed.reddit.com",
  "https://assets.pinterest.com",
] as const;

/** Each service's own domains, short links included: a short link may
 * only lead to one of these. */
export const EMBED_HOSTS: Record<EmbedProvider, RegExp> = {
  youtube: /^(?:(?:www|m|music)\.)?youtube\.com$|^youtu\.be$/,
  vimeo: /^(?:www\.|player\.)?vimeo\.com$/,
  loom: /^(?:www\.)?loom\.com$/,
  tiktok: /^(?:(?:www|m|vm|vt)\.)?tiktok\.com$/,
  twitch: /^(?:(?:www|m|clips)\.)?twitch\.tv$/,
  spotify: /^open\.spotify\.com$|^spoti\.fi$|^spotify\.link$/,
  soundcloud: /^(?:(?:www|m|on)\.)?soundcloud\.com$/,
  applemusic: /^music\.apple\.com$/,
  applepodcasts: /^podcasts\.apple\.com$/,
  x: /^(?:(?:www|mobile)\.)?(?:x|twitter)\.com$/,
  instagram: /^(?:www\.)?instagram\.com$/,
  facebook: /^(?:(?:www|m|web)\.)?facebook\.com$|^fb\.watch$/,
  linkedin: /^(?:(?:www|[a-z]{2})\.)?linkedin\.com$/,
  threads: /^(?:www\.)?threads\.(?:net|com)$/,
  bluesky: /^bsky\.app$/,
  reddit: /^(?:(?:www|old|new|m)\.)?reddit\.com$/,
  pinterest:
    /^(?:(?:www|[a-z]{2})\.)?pinterest\.(?:com|co\.uk|ca|de|fr|es|it|com\.au|jp)$|^pin\.it$/,
};

const SHORT_HOSTS =
  /^(?:vm\.tiktok\.com|vt\.tiktok\.com|spoti\.fi|spotify\.link|on\.soundcloud\.com|pin\.it|fb\.watch)$/;

export function toUrl(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.length > 2000) return null;
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

/** The provider whose domain a link is on, or null. */
export function providerOfHost(hostname: string): EmbedProvider | null {
  const host = hostname.toLowerCase();
  for (const provider of EMBED_PROVIDERS) {
    if (EMBED_HOSTS[provider].test(host)) return provider;
  }
  return null;
}

function made(
  provider: EmbedProvider,
  embedId: string,
  aspect?: "9:16",
): ParsedEmbed | null {
  if (!validEmbedId(provider, embedId)) return null;
  const kind = EMBED_SPECS[provider].kind;
  return {
    provider,
    embedId,
    kind,
    aspect:
      aspect ?? (kind === "video" ? (provider === "tiktok" ? "9:16" : "16:9") : null),
  };
}

/**
 * The provider and id of a pasted link from one of the 17 services; a
 * PendingEmbed when the server must follow it first; null for anything
 * else (show EMBED_UNSUPPORTED). Only https (or bare) links on each
 * service's own domains.
 */
export function parseEmbedUrl(input: string): ParsedEmbed | PendingEmbed | null {
  const url = toUrl(input);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  const provider = providerOfHost(host);
  if (!provider) return null;
  if (SHORT_HOSTS.test(host)) return { provider, pending: "short_link" };
  const path = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const q = url.searchParams;

  switch (provider) {
    case "youtube": {
      if (host === "youtu.be") return made("youtube", path[0] ?? "");
      if (path[0] === "watch") return made("youtube", q.get("v") ?? "");
      if (path[0] === "shorts" && path[1]) return made("youtube", `${path[1]}~s`, "9:16");
      if ((path[0] === "embed" || path[0] === "live") && path[1])
        return made("youtube", path[1]);
      return null;
    }
    case "vimeo": {
      if (path[0] === "video" && path[1]) {
        const h = q.get("h");
        return made("vimeo", h ? `${path[1]}~${h}` : path[1]);
      }
      if (path[0] && /^\d+$/.test(path[0])) {
        const h = path[1] ?? q.get("h");
        return made("vimeo", h ? `${path[0]}~${h}` : path[0]);
      }
      return null;
    }
    case "loom": {
      if ((path[0] === "share" || path[0] === "embed") && path[1]) {
        return made("loom", /([a-f0-9]{32})$/.exec(path[1])?.[1] ?? path[1]);
      }
      return null;
    }
    case "tiktok": {
      const i = path.indexOf("video");
      if (i >= 0 && path[i + 1]) return made("tiktok", path[i + 1]);
      if (path[0] === "embed" && path[1] === "v2" && path[2])
        return made("tiktok", path[2]);
      return null;
    }
    case "twitch": {
      if (host.startsWith("clips.") && path[0]) return made("twitch", `clip:${path[0]}`);
      if (path[0] === "videos" && path[1]) return made("twitch", `video:${path[1]}`);
      if (path[1] === "clip" && path[2]) return made("twitch", `clip:${path[2]}`);
      if (
        path.length === 1 &&
        !["directory", "videos", "p", "settings"].includes(path[0])
      )
        return made("twitch", `channel:${path[0].toLowerCase()}`);
      return null;
    }
    case "spotify": {
      const rest = path[0]?.startsWith("intl-") ? path.slice(1) : path;
      const parts = rest[0] === "embed" ? rest.slice(1) : rest;
      if (parts[0] && parts[1]) return made("spotify", `${parts[0]}:${parts[1]}`);
      return null;
    }
    case "soundcloud": {
      const parts = path.map((p) => p.toLowerCase());
      if (parts.length === 2) return made("soundcloud", `${parts[0]}/${parts[1]}`);
      if (parts.length === 3 && parts[1] === "sets")
        return made("soundcloud", `${parts[0]}/sets/${parts[2]}`);
      return null;
    }
    case "applemusic": {
      // music.apple.com/in/album/slug/123?i=456
      if (path.length < 3) return null;
      const [cc, type, ...rest] = path;
      const i = q.get("i");
      const id = `${cc.toLowerCase()}/${type}/${rest.join("/")}${i ? `?i=${i}` : ""}`;
      return made("applemusic", id);
    }
    case "applepodcasts": {
      if (path.length < 3 || path[1] !== "podcast") return null;
      const i = q.get("i");
      return made(
        "applepodcasts",
        `${path[0].toLowerCase()}/podcast/${path.slice(2).join("/")}${i ? `?i=${i}` : ""}`,
      );
    }
    case "x": {
      if (path[1] === "status" && path[2]) return made("x", `${path[0]}/${path[2]}`);
      return null;
    }
    case "instagram": {
      const parts =
        path[0] === "p" || path[0] === "reel" || path[0] === "tv" ? path : path.slice(1);
      if (parts[1]) {
        return made(
          "instagram",
          `${parts[0]}/${parts[1]}`,
          parts[0] === "reel" ? "9:16" : undefined,
        );
      }
      return null;
    }
    case "facebook": {
      if (path[0] === "watch" && q.get("v"))
        return made("facebook", `video:${q.get("v")}`);
      if (path[0] === "reel" && path[1])
        return made("facebook", `reel:${path[1]}`, "9:16");
      if (path[1] === "videos" && path[2]) return made("facebook", `video:${path[2]}`);
      if (path[1] === "posts" && path[2])
        return made("facebook", `post:${path[0]}/${path[2]}`);
      return null;
    }
    case "linkedin": {
      const urn = /urn:li:(activity|share|ugcPost):(\d+)/.exec(url.pathname);
      if (urn) return made("linkedin", `${urn[1]}:${urn[2]}`);
      const slug = /-(activity|share|ugcPost)-(\d{10,25})-/.exec(`${path[1] ?? ""}-`);
      if (path[0] === "posts" && slug) return made("linkedin", `${slug[1]}:${slug[2]}`);
      return null;
    }
    case "threads": {
      if (path[0]?.startsWith("@") && path[1] === "post" && path[2]) {
        return made("threads", `${path[0].slice(1)}/${path[2]}`);
      }
      return null;
    }
    case "bluesky": {
      if (path[0] !== "profile" || path[2] !== "post" || !path[1] || !path[3])
        return null;
      if (path[1].startsWith("did:")) return made("bluesky", `${path[1]}/${path[3]}`);
      return /^[a-z0-9.-]{3,253}$/i.test(path[1]) && /^[a-z2-7]{10,20}$/.test(path[3])
        ? { provider: "bluesky", pending: "handle" }
        : null;
    }
    case "reddit": {
      if (path[0] === "r" && path[2] === "comments" && path[3]) {
        return made("reddit", `${path[1]}/${path[3].toLowerCase()}`);
      }
      return null;
    }
    case "pinterest": {
      if (path[0] === "pin" && path[1]) {
        // "…/pin/123/" or "…/pin/some-title--123/"
        return made("pinterest", /(\d{5,25})$/.exec(path[1])?.[1] ?? path[1]);
      }
      return null;
    }
  }
}

export function isPending(parsed: ParsedEmbed | PendingEmbed): parsed is PendingEmbed {
  return "pending" in parsed;
}

/** Post heights: most of one shows, scrolling inside beyond 70% of the
 * screen. Audio players at their compact height. */
const HEIGHTS: Partial<Record<EmbedProvider, number>> = {
  tiktok: 740,
  spotify: 152,
  soundcloud: 166,
  applemusic: 175,
  applepodcasts: 175,
  x: 560,
  instagram: 640,
  facebook: 600,
  linkedin: 560,
  threads: 560,
  bluesky: 480,
  reddit: 480,
  pinterest: 600,
};

/** How a stored block's player is sized: a ratio (videos) or a height. */
export function embedShape(
  provider: EmbedProvider,
  embedId: string,
): { kind: EmbedKind; aspect: "16:9" | "9:16" | null; height: number | null } {
  const kind = EMBED_SPECS[provider].kind;
  if (provider === "youtube" && embedId.endsWith("~s")) {
    return { kind, aspect: "9:16", height: null };
  }
  if (provider === "facebook" && embedId.startsWith("reel:")) {
    return { kind, aspect: "9:16", height: null };
  }
  if (provider === "facebook" && embedId.startsWith("video:")) {
    return { kind, aspect: "16:9", height: null };
  }
  if (provider === "instagram" && embedId.startsWith("reel/")) {
    return { kind, aspect: null, height: 740 };
  }
  const height = HEIGHTS[provider];
  return height ? { kind, aspect: null, height } : { kind, aspect: "16:9", height: null };
}

/**
 * The player's address: each service's official embed page, with
 * privacy options where it has them. `host` is the form page's own host
 * (Twitch only plays inside pages it's told about).
 */
export function embedSrc(provider: EmbedProvider, embedId: string, host: string): string {
  const e = encodeURIComponent;
  switch (provider) {
    case "youtube":
      return `https://www.youtube-nocookie.com/embed/${embedId.replace(/~s$/, "")}?rel=0&playsinline=1&autoplay=1`;
    case "vimeo": {
      const [id, h] = embedId.split("~");
      return `https://player.vimeo.com/video/${id}?dnt=1&autoplay=1${h ? `&h=${e(h)}` : ""}`;
    }
    case "loom":
      return `https://www.loom.com/embed/${embedId}`;
    case "tiktok":
      return `https://www.tiktok.com/embed/v2/${embedId}`;
    case "twitch": {
      const [type, value] = splitOnce(embedId);
      if (type === "clip")
        return `https://clips.twitch.tv/embed?clip=${e(value)}&parent=${e(host)}&autoplay=false`;
      return `https://player.twitch.tv/?${type}=${e(type === "video" ? `v${value}` : value)}&parent=${e(host)}&autoplay=false`;
    }
    case "spotify": {
      const [type, id] = embedId.split(":");
      return `https://open.spotify.com/embed/${type}/${id}`;
    }
    case "soundcloud":
      return `https://w.soundcloud.com/player/?url=${e(`https://soundcloud.com/${embedId}`)}&visual=false&show_comments=false`;
    case "applemusic":
      return `https://embed.music.apple.com/${embedId}`;
    case "applepodcasts":
      return `https://embed.podcasts.apple.com/${embedId}`;
    case "x":
      return `https://platform.twitter.com/embed/Tweet.html?id=${embedId.split("/")[1]}&dnt=true`;
    case "instagram":
      return `https://www.instagram.com/${embedId}/embed/captioned/`;
    case "facebook": {
      const [type, rest] = splitOnce(embedId);
      if (type === "post")
        return `https://www.facebook.com/plugins/post.php?href=${e(`https://www.facebook.com/${rest.replace("/", "/posts/")}`)}&show_text=true`;
      return `https://www.facebook.com/plugins/video.php?href=${e(embedPageUrl(provider, embedId))}&show_text=false`;
    }
    case "linkedin":
      return `https://www.linkedin.com/embed/feed/update/urn:li:${embedId}`;
    case "threads": {
      const [user, code] = embedId.split("/");
      return `https://www.threads.net/@${user}/post/${code}/embed`;
    }
    case "bluesky": {
      const [did, rkey] = embedId.split("/");
      return `https://embed.bsky.app/embed/${did}/app.bsky.feed.post/${rkey}`;
    }
    case "reddit": {
      const [sub, id] = embedId.split("/");
      return `https://embed.reddit.com/r/${sub}/comments/${id}/?embed=true&theme=light`;
    }
    case "pinterest":
      return `https://assets.pinterest.com/ext/embed.html?id=${embedId}`;
  }
}

/** The post's or player's public page: for the oEmbed lookups, and the
 * "Open on …" link. */
export function embedPageUrl(provider: EmbedProvider, embedId: string): string {
  switch (provider) {
    case "youtube":
      return embedId.endsWith("~s")
        ? `https://www.youtube.com/shorts/${embedId.slice(0, -2)}`
        : `https://www.youtube.com/watch?v=${embedId}`;
    case "vimeo": {
      const [id, h] = embedId.split("~");
      return `https://vimeo.com/${id}${h ? `/${h}` : ""}`;
    }
    case "loom":
      return `https://www.loom.com/share/${embedId}`;
    case "tiktok":
      return `https://www.tiktok.com/@/video/${embedId}`;
    case "twitch": {
      const [type, value] = splitOnce(embedId);
      if (type === "video") return `https://www.twitch.tv/videos/${value}`;
      if (type === "clip") return `https://clips.twitch.tv/${value}`;
      return `https://www.twitch.tv/${value}`;
    }
    case "spotify": {
      const [type, id] = embedId.split(":");
      return `https://open.spotify.com/${type}/${id}`;
    }
    case "soundcloud":
      return `https://soundcloud.com/${embedId}`;
    case "applemusic":
      return `https://music.apple.com/${embedId}`;
    case "applepodcasts":
      return `https://podcasts.apple.com/${embedId}`;
    case "x": {
      const [user, id] = embedId.split("/");
      return `https://x.com/${user}/status/${id}`;
    }
    case "instagram":
      return `https://www.instagram.com/${embedId}/`;
    case "facebook": {
      const [type, rest] = splitOnce(embedId);
      if (type === "post")
        return `https://www.facebook.com/${rest.replace("/", "/posts/")}`;
      if (type === "reel") return `https://www.facebook.com/reel/${rest}`;
      return `https://www.facebook.com/watch/?v=${rest}`;
    }
    case "linkedin":
      return `https://www.linkedin.com/feed/update/urn:li:${embedId}/`;
    case "threads": {
      const [user, code] = embedId.split("/");
      return `https://www.threads.net/@${user}/post/${code}`;
    }
    case "bluesky": {
      const [did, rkey] = embedId.split("/");
      return `https://bsky.app/profile/${did}/post/${rkey}`;
    }
    case "reddit": {
      const [sub, id] = embedId.split("/");
      return `https://www.reddit.com/r/${sub}/comments/${id}/`;
    }
    case "pinterest":
      return `https://www.pinterest.com/pin/${embedId}/`;
  }
}

/** Where the facade's picture comes from: our own server, so the service
 * sees nothing until someone taps. */
export function embedThumbPath(provider: EmbedProvider, embedId: string): string {
  // Ids can hold "/" (Instagram's "p/…"), so the id goes in the query.
  return `/api/responses/media/thumb/${provider}/embed?id=${encodeURIComponent(embedId)}`;
}

/** The key the daily check files a post under. */
export function embedKey(provider: EmbedProvider, embedId: string): string {
  return `${provider}:${embedId}`;
}

/** "Play Instagram post by @sahyadritreks" — the facade button's name. */
export function facadeLabel(
  provider: EmbedProvider,
  preview: { author?: string; title?: string } | undefined,
): string {
  const spec = EMBED_SPECS[provider];
  const verb = spec.kind === "post" ? "View" : "Play";
  const by = preview?.author ? ` by ${preview.author}` : "";
  return `${verb} ${spec.name} ${spec.noun}${by}`;
}

/** A few sample links per service, for the builder's hint and tests. */
export const EMBED_SAMPLES: Record<EmbedProvider, string> = {
  youtube: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  vimeo: "https://vimeo.com/76979871",
  loom: "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184",
  tiktok: "https://www.tiktok.com/@sahyadritreks/video/7311234567890123456",
  twitch: "https://www.twitch.tv/videos/2001234567",
  spotify: "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
  soundcloud: "https://soundcloud.com/arijitsingh/tum-hi-ho",
  applemusic: "https://music.apple.com/in/album/kesariya/1622044420?i=1622044533",
  applepodcasts:
    "https://podcasts.apple.com/in/podcast/the-ranveer-show/id1468183012?i=1000640000000",
  x: "https://x.com/sahyadritreks/status/1866001234567890123",
  instagram: "https://www.instagram.com/p/C9xT2kLq8Zr/",
  facebook: "https://www.facebook.com/sahyadritreks/posts/1234567890123",
  linkedin:
    "https://www.linkedin.com/posts/sahyadri-treks_rajmachi-activity-7271234567890123456-AbCd",
  threads: "https://www.threads.net/@sahyadritreks/post/C9xT2kLq8Zr",
  bluesky: "https://bsky.app/profile/did:plc:z72i7hdynmk6r22z27h6tvur/post/3lbsx2v6ow22w",
  reddit: "https://www.reddit.com/r/pune/comments/1h9xk2p/rajmachi_this_weekend/",
  pinterest: "https://in.pinterest.com/pin/123456789012345678/",
};

/** "clip:a:b" → ["clip", "a:b"]. */
function splitOnce(value: string): [string, string] {
  const i = value.indexOf(":");
  return i < 0 ? [value, ""] : [value.slice(0, i), value.slice(i + 1)];
}

/** Every linked post in a form, questions and endings. */
export function embedsIn(
  schema: FormSchemaV1,
): { provider: EmbedProvider; embedId: string }[] {
  const out = new Map<string, { provider: EmbedProvider; embedId: string }>();
  for (const holder of [...schema.questions, ...schema.endings]) {
    for (const block of holder.blocks ?? []) {
      if (block.kind === "embed") {
        out.set(embedKey(block.provider, block.embedId), {
          provider: block.provider,
          embedId: block.embedId,
        });
      }
    }
  }
  return [...out.values()];
}
