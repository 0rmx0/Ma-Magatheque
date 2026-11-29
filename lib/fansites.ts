import type { IsbnMetadata } from "./isbn";

export type FansiteSearchResult = IsbnMetadata & { source: string };

const NAUTILJON_BASE = "https://www.nautiljon.com";
const MANGA_NEWS_BASE = "https://www.manga-news.com";

// Nautiljon and Manga-News expose no public API, only HTML pages (Nautiljon
// additionally sits behind Cloudflare), so requests send browser-like
// headers and every parser fails soft (null / []) when the markup changes.
const BROWSER_HEADERS = {
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "fr-FR,fr;q=0.9,en;q=0.8",
  "user-agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
};

async function fetchHtml(url: string, timeoutMs = 10000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: BROWSER_HEADERS });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function unescapeHtml(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function stripTags(html: string): string {
  return unescapeHtml(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function absoluteUrl(base: string, url: string | null | undefined): string | null {
  if (!url) return null;
  const clean = unescapeHtml(url).trim();
  if (!clean) return null;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith("//")) return `https:${clean}`;
  return `${base}${clean.startsWith("/") ? "" : "/"}${clean}`;
}

function metaContent(html: string, attr: string, value: string): string | null {
  const patterns = [
    new RegExp(`<meta\\b[^>]*${attr}="${value}"[^>]*content="([^"]*)"`, "i"),
    new RegExp(`<meta\\b[^>]*content="([^"]*)"[^>]*${attr}="${value}"`, "i"),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) return unescapeHtml(match[1]);
  }
  return null;
}

function firstImage(html: string, needle: string): string | null {
  return html.match(new RegExp(`<img\\b[^>]*src="([^"]*${needle}[^"]*)"`, "i"))?.[1] ?? null;
}

// --- Nautiljon -----------------------------------------------------------
// Series descriptions follow a stable pattern, both in search snippets and
// in the series-page meta description:
// "One Piece est un manga, de type shônen, signé Oda Eiichiro, publié en
//  1997, originaire du Japon, en 113 tomes chez Glénat (en cours), mélant …"
type NautiljonDetails = {
  authors: string[];
  publisher: string | null;
  totalVolumes: number | null;
};

export function parseNautiljonDetails(text: string): NautiljonDetails {
  const authorsRaw =
    text.match(/sign[ée]\s+(.+?),?\s*(?:publication\s*:\s*\d{4}|publi[ée] en \d{4})/i)?.[1] ?? "";
  const authors = authorsRaw
    .split(/\s+et\s+|,|&/i)
    .map((author) => author.replace(/[.,;\s]+$/, "").trim())
    .filter(Boolean);
  const vf = text.match(/en\s+(\d+)\s+tomes?\s+chez\s+([^(),]+?)\s*\(/i);
  return {
    authors,
    publisher: vf ? vf[2].trim() : null,
    totalVolumes: vf ? Number(vf[1]) : null,
  };
}

// Search listing /mangas/?q=… : one anchor per series, /mangas/<slug>.html,
// with the cover and the description in the surrounding block.
export function parseNautiljonSearch(html: string): FansiteSearchResult[] {
  const results: FansiteSearchResult[] = [];
  const seen = new Set<string>();
  const anchorRe = /<a\b[^>]*?href="(\/mangas\/[^"/?#]+\.html)"[^>]*?>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    const path = match[1];
    if (seen.has(path)) continue;
    seen.add(path);
    const tag = match[0].slice(0, match[0].indexOf(">") + 1);
    const titleAttr = tag.match(/title="([^"]*)"/i)?.[1] ?? null;
    const title = stripTags(match[2]) || (titleAttr ? stripTags(titleAttr) : "");
    if (!title || title.length > 120) continue;
    const rest = html.slice(match.index, match.index + 3000);
    const imgRaw = firstImage(rest, "images/manga/") ?? firstImage(match[2], "images/manga/");
    const descRaw = rest.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? null;
    const description = descRaw ? stripTags(descRaw) : null;
    const details = description
      ? parseNautiljonDetails(description)
      : { authors: [], publisher: null, totalVolumes: null };
    const cover = absoluteUrl(NAUTILJON_BASE, imgRaw);
    results.push({
      title,
      seriesTitle: title,
      number: null,
      totalVolumes: details.totalVolumes,
      authors: details.authors,
      publisher: details.publisher,
      description,
      coverUrl: cover ? cover.replace("/mini/", "/") : null,
      source: "Nautiljon",
    });
  }
  return results.slice(0, 10);
}

export type NautiljonVolumeLink = {
  slug: string;
  number: number;
  title: string;
  coverUrl: string | null;
};

// Volume anchors look like /mangas/<slug>/volume-<n>,<id>.html.
export function parseNautiljonVolumeLinks(html: string): NautiljonVolumeLink[] {
  const links: NautiljonVolumeLink[] = [];
  const seen = new Set<string>();
  const re =
    /<a\b[^>]*?href="(\/mangas\/([^"/]+)\/volume-(\d+),\d+\.html)"[^>]*?>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const href = match[1];
    if (seen.has(href)) continue;
    seen.add(href);
    const title = stripTags(match[4]);
    if (!title) continue;
    const rest = html.slice(match.index, match.index + 1500);
    const imgRaw = firstImage(rest, "images/manga_volumes/");
    const cover = absoluteUrl(NAUTILJON_BASE, imgRaw);
    links.push({
      slug: match[2],
      number: Number(match[3]),
      title,
      coverUrl: cover ? cover.replace("/mini/", "/") : null,
    });
  }
  return links;
}

export function parseNautiljonSeriesPage(html: string): IsbnMetadata | null {
  const ogTitle = metaContent(html, "property", "og:title");
  const titleTag = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1];
  const title = stripTags(ogTitle ?? titleTag ?? "").replace(/\s*-\s*Nautiljon\s*$/i, "").trim();
  if (!title) return null;
  const description = metaContent(html, "name", "description");
  const details = description
    ? parseNautiljonDetails(description)
    : { authors: [], publisher: null, totalVolumes: null };
  return {
    title,
    seriesTitle: title,
    number: null,
    totalVolumes: details.totalVolumes,
    authors: details.authors,
    publisher: details.publisher,
    description,
    coverUrl: absoluteUrl(NAUTILJON_BASE, metaContent(html, "property", "og:image")),
  };
}

export async function searchNautiljon(query: string): Promise<FansiteSearchResult[]> {
  const html = await fetchHtml(`${NAUTILJON_BASE}/mangas/?q=${encodeURIComponent(query)}&tri=1`);
  return html ? parseNautiljonSearch(html) : [];
}

// Nautiljon full-text search indexes the volume EANs, so an ISBN query lands
// on the volume page (/mangas/<slug>/volume-<n>,<id>.html).
export async function lookupNautiljonByIsbn(isbn: string): Promise<IsbnMetadata | null> {
  const html = await fetchHtml(`${NAUTILJON_BASE}/mangas/?q=${encodeURIComponent(isbn)}`);
  if (!html || !html.includes(isbn)) return null;
  const volume = parseNautiljonVolumeLinks(html)[0];
  if (!volume) return null;
  const seriesHtml = await fetchHtml(`${NAUTILJON_BASE}/mangas/${volume.slug}.html`);
  const series = seriesHtml ? parseNautiljonSeriesPage(seriesHtml) : null;
  return {
    title: volume.title,
    seriesTitle: series?.seriesTitle ?? null,
    number: volume.number,
    totalVolumes: series?.totalVolumes ?? null,
    authors: series?.authors ?? [],
    publisher: series?.publisher ?? null,
    description: series?.description ?? null,
    coverUrl: volume.coverUrl ?? series?.coverUrl ?? null,
  };
}

// --- Manga-News ----------------------------------------------------------
// Series meta description pattern:
// "One Piece est un manga shonen créé en 1997 par Eiichirô ODA, édité par
//  Glénat (Shonen) prépublié dans Shônen Jump"
export function parseMangaNewsDetails(text: string): { authors: string[]; publisher: string | null } {
  const authorsRaw = text.match(/par\s+(.+?),\s*[eé]dit[eé]\s+par/i)?.[1] ?? "";
  const authors = authorsRaw
    .split(/\s+et\s+|,|&/i)
    .map((author) => author.replace(/[.,;\s]+$/, "").trim())
    .filter(Boolean);
  const publisher = text.match(/[eé]dit[eé]\s+par\s+([^(),]+)/i)?.[1]?.trim() ?? null;
  return { authors, publisher };
}

// Search listing /index.php/recherche/?q=… : one anchor per series,
// /index.php/serie/<slug> (or the newer /manga/<slug>), with the cover image
// under /public/images/series/.
export function parseMangaNewsSearch(html: string): FansiteSearchResult[] {
  const results: FansiteSearchResult[] = [];
  const seen = new Set<string>();
  const anchorRe =
    /<a\b[^>]*?href="(?:https?:\/\/www\.manga-news\.com)?(\/index\.php\/serie\/[^"/?#]+|\/manga\/[^"/?#]+)"[^>]*?>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    const path = match[1];
    if (seen.has(path)) continue;
    seen.add(path);
    const rest = html.slice(match.index, match.index + 3000);
    const imgRaw =
      firstImage(rest, "/public/images/series/") ?? firstImage(match[2], "/public/images/series/");
    const alt = match[2].match(/<img\b[^>]*?alt="([^"]*)"/i)?.[1] ?? null;
    const title = stripTags(match[2]) || (alt ? stripTags(alt) : "");
    if (!title || title.length > 120) continue;
    results.push({
      title,
      seriesTitle: title,
      number: null,
      authors: [],
      publisher: null,
      description: null,
      coverUrl: absoluteUrl(MANGA_NEWS_BASE, imgRaw),
      source: "Manga-News",
    });
  }
  return results.slice(0, 10);
}

export type MangaNewsVolumeLink = {
  slug: string;
  number: number;
  title: string;
};

// Volume anchors use the newer /manga/<slug>/vol-<n> format.
export function parseMangaNewsVolumeLinks(html: string): MangaNewsVolumeLink[] {
  const links: MangaNewsVolumeLink[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*?href="(?:https?:\/\/www\.manga-news\.com)?\/manga\/([^"/?#]+)\/vol-(\d+)"[^>]*?>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const href = match[0];
    if (seen.has(href)) continue;
    seen.add(href);
    const title = stripTags(match[3]);
    if (!title) continue;
    links.push({ slug: match[1], number: Number(match[2]), title });
  }
  return links;
}

export function parseMangaNewsSeriesPage(html: string): IsbnMetadata | null {
  const ogTitle = metaContent(html, "property", "og:title");
  const titleTag = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1];
  const title = stripTags(ogTitle ?? titleTag ?? "")
    .replace(/\s*-\s*Manga\s*s[eé]rie\s*-\s*Manga news\s*$/i, "")
    .replace(/\s*-\s*Manga news\s*$/i, "")
    .trim();
  if (!title) return null;
  const description = metaContent(html, "name", "description");
  const details = description
    ? parseMangaNewsDetails(description)
    : { authors: [], publisher: null };
  return {
    title,
    seriesTitle: title,
    number: null,
    authors: details.authors,
    publisher: details.publisher,
    description,
    coverUrl: absoluteUrl(MANGA_NEWS_BASE, metaContent(html, "property", "og:image")),
  };
}

export async function searchMangaNews(query: string): Promise<FansiteSearchResult[]> {
  const html = await fetchHtml(
    `${MANGA_NEWS_BASE}/index.php/recherche/?q=${encodeURIComponent(query)}&t=16`,
  );
  return html ? parseMangaNewsSearch(html) : [];
}

export async function lookupMangaNewsByIsbn(isbn: string): Promise<IsbnMetadata | null> {
  const html = await fetchHtml(
    `${MANGA_NEWS_BASE}/index.php/recherche/?q=${encodeURIComponent(isbn)}`,
  );
  if (!html || !html.includes(isbn)) return null;
  const volume = parseMangaNewsVolumeLinks(html)[0];
  if (!volume) return null;
  const seriesHtml =
    (await fetchHtml(`${MANGA_NEWS_BASE}/manga/${volume.slug}`)) ??
    (await fetchHtml(`${MANGA_NEWS_BASE}/index.php/serie/${volume.slug}`));
  const series = seriesHtml ? parseMangaNewsSeriesPage(seriesHtml) : null;
  return {
    title: volume.title,
    seriesTitle: series?.seriesTitle ?? null,
    number: volume.number,
    totalVolumes: null,
    authors: series?.authors ?? [],
    publisher: series?.publisher ?? null,
    description: series?.description ?? null,
    coverUrl: series?.coverUrl ?? null,
  };
}
