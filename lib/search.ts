import {
  fetchJson,
  fetchText,
  xmlUnescape,
  parseUnimarcRecord,
  lookupAniListInfo,
  lookupIsbn,
  type IsbnMetadata,
} from "@/lib/isbn";
import {
  lookupMangaNewsByIsbn,
  lookupNautiljonByIsbn,
  searchMangaNews,
  searchNautiljon,
} from "@/lib/fansites";
import { extractTomeNumber, normalizeTitle } from "@/lib/series";

export type TitleSearchResult = IsbnMetadata & { source: string };

const SOURCE_ORDER = ["BnF", "Sudoc", "Nautiljon", "Manga-News", "Google Books", "OpenLibrary", "AniList"];

function cleanQuery(query: string): string {
  return query.replace(/"/g, "").trim();
}

// BnF catalogue SRU by title; the French legal deposit covers French manga
// editions, and UNIMARC records carry the series (225) and tome number. When a
// tome number is known, appending it to the title query targets that volume.
async function searchBnf(query: string, tomeNumber: number | null): Promise<TitleSearchResult[]> {
  const q = cleanQuery(query);
  const fetchResults = async (cql: string, max: number): Promise<TitleSearchResult[]> => {
    const encoded = encodeURIComponent(cql);
    const xml = await fetchText(
      `https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=${encoded}&recordSchema=unimarcxchange&maximumRecords=${max}`,
    );
    if (!xml) return [];
    const results: TitleSearchResult[] = [];
    const recordRe = /<[^>]*recordData[^>]*>([\s\S]*?)<\/[^>]*recordData>/g;
    let recordMatch: RegExpExecArray | null;
    while ((recordMatch = recordRe.exec(xml)) !== null) {
      const metadata = parseUnimarcRecord(recordMatch[1]);
      if (metadata?.title) results.push({ ...metadata, source: "BnF" });
    }
    return results;
  };
  // With a tome number, combine the targeted query ("series N") with a broad
  // one on the series title so the main series record is present too.
  const targeted =
    tomeNumber != null ? await fetchResults(`bib.title all "${q} ${tomeNumber}"`, 10) : [];
  const broad = await fetchResults(`bib.title all "${q}"`, tomeNumber != null ? 30 : 10);
  const merged = [...targeted, ...broad];
  if (merged.length > 0) return merged;
  return fetchResults(`bib.anywhere all "${q}"`, 10);
}

// Sudoc SRU only exposes Dublin Core for title search (pica schema otherwise).
async function searchSudoc(query: string): Promise<TitleSearchResult[]> {
  const cql = encodeURIComponent(`dc.title all "${cleanQuery(query)}"`);
  const xml = await fetchText(
    `https://www.sudoc.abes.fr/sru?operation=searchRetrieve&version=1.1&query=${cql}&recordSchema=dc&maximumRecords=10`,
  );
  if (!xml) return [];
  const results: TitleSearchResult[] = [];
  const recordRe = /<[^>]*recordData[^>]*>([\s\S]*?)<\/[^>]*recordData>/g;
  const fieldRe = (tag: string) =>
    new RegExp(`<(?:[a-zA-Z0-9]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[a-zA-Z0-9]+:)?${tag}>`, "g");
  let recordMatch: RegExpExecArray | null;
  while ((recordMatch = recordRe.exec(xml)) !== null) {
    const record = recordMatch[1];
    const collect = (tag: string): string[] => {
      const values: string[] = [];
      const re = fieldRe(tag);
      let m: RegExpExecArray | null;
      while ((m = re.exec(record)) !== null) {
        const value = xmlUnescape(m[1]).trim();
        if (value) values.push(value);
      }
      return values;
    };
    const titles = collect("title");
    const title = titles[0];
    if (!title) continue;
    const subtitle = titles[1] ?? null;
    results.push({
      title: subtitle ? `${title} : ${subtitle}` : title,
      seriesTitle: null,
      number: extractTomeNumber(title),
      authors: collect("creator"),
      publisher: collect("publisher")[0] ?? null,
      description: collect("description")[0] ?? null,
      coverUrl: null,
      source: "Sudoc",
    });
  }
  return results;
}

type GoogleBooksVolumeInfo = {
  title?: string;
  authors?: string[];
  publisher?: string;
  description?: string;
  imageLinks?: { thumbnail?: string; smallThumbnail?: string };
};

async function searchGoogleBooks(query: string): Promise<TitleSearchResult[]> {
  const data = (await fetchJson(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(`intitle:${cleanQuery(query)}`)}&maxResults=10`,
  )) as { items?: { volumeInfo?: GoogleBooksVolumeInfo }[] } | null;
  return (data?.items ?? [])
    .map((item) => item.volumeInfo)
    .filter((info): info is GoogleBooksVolumeInfo => Boolean(info?.title))
    .map((info) => ({
      title: info.title as string,
      seriesTitle: null,
      number: extractTomeNumber(info.title as string),
      authors: info.authors ?? [],
      publisher: info.publisher ?? null,
      description: info.description ?? null,
      coverUrl:
        (info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? null)?.replace(
          /^http:/,
          "https:",
        ) ?? null,
      source: "Google Books",
    }));
}

type OpenLibraryDoc = {
  title?: string;
  subtitle?: string;
  author_name?: string[];
  publisher?: string[];
  cover_i?: number;
};

async function searchOpenLibrary(query: string): Promise<TitleSearchResult[]> {
  const data = (await fetchJson(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(cleanQuery(query))}&limit=10&fields=title,subtitle,author_name,publisher,cover_i`,
  )) as { docs?: OpenLibraryDoc[] } | null;
  return (data?.docs ?? [])
    .filter((doc) => doc.title)
    .map((doc) => {
      const title = doc.subtitle ? `${doc.title} : ${doc.subtitle}` : (doc.title as string);
      return {
        title,
        seriesTitle: null,
        number: extractTomeNumber(title),
        authors: doc.author_name ?? [],
        publisher: doc.publisher?.[0] ?? null,
        description: null,
        coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null,
        source: "OpenLibrary",
      };
    });
}

type AniListMedia = {
  title?: { romaji?: string | null; native?: string | null } | null;
  description?: string | null;
  volumes?: number | null;
  coverImage?: { extraLarge?: string | null; large?: string | null } | null;
  staff?: { edges?: { role?: string | null; node?: { name?: { full?: string | null } | null } | null }[] } | null;
};

// AniList is the best manga-specific source for covers and summaries when no
// ISBN exists; it has no ISBN index, only title search.
async function searchAniList(query: string): Promise<TitleSearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        query:
          "query ($search: String) { Page(perPage: 8) { media(search: $search, type: MANGA, sort: SEARCH_MATCH) { title { romaji native } description(asHtml: false) volumes coverImage { extraLarge large } staff { edges { role node { name { full } } } } } } }",
        variables: { search: cleanQuery(query) },
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: { Page?: { media?: AniListMedia[] } } };
    return (data.data?.Page?.media ?? [])
      .filter((media) => media.title?.romaji || media.title?.native)
      .map((media) => {
        const romaji = media.title?.romaji ?? media.title?.native ?? "";
        const authors = (media.staff?.edges ?? [])
          .filter((edge) => edge.role && /story|art/i.test(edge.role) && edge.node?.name?.full)
          .map((edge) => edge.node?.name?.full as string);
        const description = (media.description ?? "")
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<[^>]+>/g, "")
          .trim();
        return {
          title: romaji,
          seriesTitle: romaji,
          number: null,
          totalVolumes: media.volumes && media.volumes > 0 ? media.volumes : null,
          authors,
          publisher: null,
          description: description || null,
          coverUrl: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
          source: "AniList",
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// Title-based metadata lookup used when no ISBN is available. Sources run in
// parallel; results are deduplicated and ranked with BnF/Sudoc first (French
// legal deposit / union catalogue), then the French manga databases Nautiljon
// and Manga-News (HTML scraping), then the open book APIs, then AniList.
export async function searchByTitle(query: string, maxResults = 10): Promise<TitleSearchResult[]> {
  const trimmed = cleanQuery(query);
  if (trimmed.length < 2) return [];
  // Search on the series title: a tome suffix ("... tome 5") narrows catalog
  // title indexes too much, so it is used only to rank/number the results.
  const queryNumber = extractTomeNumber(trimmed);
  const baseQuery =
    trimmed.replace(/(?:tome|t\.|vol\.?)\s*\d+\s*$/i, "").trim() || trimmed;
  const [bnf, sudoc, nautiljon, mangaNews, google, openLibrary, aniList] = await Promise.all([
    searchBnf(baseQuery, queryNumber),
    searchSudoc(baseQuery),
    searchNautiljon(baseQuery),
    searchMangaNews(baseQuery),
    searchGoogleBooks(baseQuery),
    searchOpenLibrary(baseQuery),
    searchAniList(baseQuery),
  ]);
  const seen = new Set<string>();
  const results: TitleSearchResult[] = [];
  for (const result of [...bnf, ...sudoc, ...nautiljon, ...mangaNews, ...google, ...openLibrary, ...aniList]) {
    const key = `${normalizeTitle(result.title)}#${result.number ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(result);
  }
  // Ranking: a tome number present in the query first, then results whose
  // title actually contains the searched series name (shortest = closest
  // match, so "One Piece" beats "One piece magazine"), then source priority.
  const baseNorm = normalizeTitle(baseQuery);
  const titleOf = (r: TitleSearchResult) => normalizeTitle(r.title);
  results.sort((a, b) => {
    const aNum = queryNumber != null && a.number === queryNumber ? 0 : 1;
    const bNum = queryNumber != null && b.number === queryNumber ? 0 : 1;
    if (aNum !== bNum) return aNum - bNum;
    const aTitle = titleOf(a).includes(baseNorm) ? 0 : 1;
    const bTitle = titleOf(b).includes(baseNorm) ? 0 : 1;
    if (aTitle !== bTitle) return aTitle - bTitle;
    const byLength = titleOf(a).length - titleOf(b).length;
    if (byLength !== 0) return byLength;
    const bySource = SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source);
    if (bySource !== 0) return bySource;
    return (b.coverUrl ? 1 : 0) - (a.coverUrl ? 1 : 0);
  });
  const top = results.slice(0, maxResults);
  // Cover / volume-count fallback via AniList for the best matches (BnF/Sudoc
  // records have no cover and no published volume count).
  for (const result of top.slice(0, 3)) {
    if (!result.coverUrl || !result.totalVolumes) {
      const info = await lookupAniListInfo(result.seriesTitle ?? result.title);
      if (!result.coverUrl) result.coverUrl = info?.coverUrl ?? null;
      if (!result.totalVolumes) result.totalVolumes = info?.totalVolumes ?? null;
    }
  }
  return top;
}

// ISBN lookup with a fansite fallback: when the catalogue APIs (BnF, Sudoc,
// Google Books, OpenLibrary) know nothing about an ISBN, try Nautiljon and
// Manga-News, whose full-text search indexes volume EANs.
export async function lookupIsbnWithFansites(isbn: string): Promise<IsbnMetadata | null> {
  const primary = await lookupIsbn(isbn);
  if (primary) return primary;
  const [nautiljon, mangaNews] = await Promise.all([
    lookupNautiljonByIsbn(isbn),
    lookupMangaNewsByIsbn(isbn),
  ]);
  return nautiljon ?? mangaNews;
}
