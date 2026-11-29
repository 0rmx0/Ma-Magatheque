export type { IsbnMetadata };

type IsbnMetadata = {
  title: string;
  seriesTitle?: string | null;
  number?: number | null;
  totalVolumes?: number | null;
  authors: string[];
  publisher: string | null;
  description: string | null;
  coverUrl: string | null;
};

function isbn13CheckDigit(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += (i % 2 === 0 ? 1 : 3) * Number(first12[i]);
  }
  return String((10 - (sum % 10)) % 10);
}

function isValidIsbn13(isbn: string): boolean {
  return /^\d{13}$/.test(isbn) && isbn[12] === isbn13CheckDigit(isbn.slice(0, 12));
}

function isValidIsbn10(isbn: string): boolean {
  if (!/^\d{9}[\dX]$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const value = isbn[i] === "X" ? 10 : Number(isbn[i]);
    sum += (10 - i) * value;
  }
  return sum % 11 === 0;
}

export function normalizeIsbn(raw: string): string | null {
  const cleaned = raw.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{13}$/.test(cleaned)) {
    return isValidIsbn13(cleaned) ? cleaned : null;
  }
  if (/^\d{9}[\dX]$/.test(cleaned)) {
    if (!isValidIsbn10(cleaned)) return null;
    const body = `978${cleaned.slice(0, 9)}`;
    return body + isbn13CheckDigit(body);
  }
  return null;
}

async function fetchRaw(url: string, accept: string, timeoutMs = 8000): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept },
    });
    return res.ok ? res : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url: string, timeoutMs = 8000): Promise<unknown> {
  const res = await fetchRaw(url, "application/json", timeoutMs);
  if (!res) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchText(url: string, timeoutMs = 8000): Promise<string | null> {
  const res = await fetchRaw(url, "application/xml, text/xml, */*", timeoutMs);
  if (!res) return null;
  try {
    return await res.text();
  } catch {
    return null;
  }
}

type GoogleBooksVolumeInfo = {
  title?: string;
  authors?: string[];
  publisher?: string;
  description?: string;
  imageLinks?: { thumbnail?: string; smallThumbnail?: string };
};

async function lookupGoogleBooks(isbn: string): Promise<IsbnMetadata | null> {
  const data = (await fetchJson(
    `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1`,
  )) as { items?: { volumeInfo?: GoogleBooksVolumeInfo }[] } | null;
  const info = data?.items?.[0]?.volumeInfo;
  if (!info?.title) return null;
  const cover = info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? null;
  return {
    title: info.title,
    authors: info.authors ?? [],
    publisher: info.publisher ?? null,
    description: info.description ?? null,
    coverUrl: cover ? cover.replace(/^http:/, "https:") : null,
  };
}

type OpenLibraryEntry = {
  title?: string;
  authors?: { name: string }[];
  publishers?: { name: string }[];
  cover?: { medium?: string; large?: string };
};

async function lookupOpenLibrary(isbn: string): Promise<IsbnMetadata | null> {
  const data = (await fetchJson(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
  )) as Record<string, OpenLibraryEntry> | null;
  const entry = data?.[`ISBN:${isbn}`];
  if (!entry?.title) return null;
  return {
    title: entry.title,
    authors: (entry.authors ?? []).map((author) => author.name),
    publisher: entry.publishers?.[0]?.name ?? null,
    description: null,
    coverUrl: entry.cover?.large ?? entry.cover?.medium ?? null,
  };
}

export function xmlUnescape(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

type MarcSubfield = { code: string; value: string };

function marcFields(recordXml: string, tag: string): MarcSubfield[][] {
  const fields: MarcSubfield[][] = [];
  const fieldRe = new RegExp(`<[^>]*datafield[^>]*\\btag="${tag}"[^>]*>([\\s\\S]*?)</[^>]*datafield>`, "g");
  let fieldMatch: RegExpExecArray | null;
  while ((fieldMatch = fieldRe.exec(recordXml)) !== null) {
    const subfields: MarcSubfield[] = [];
    const subRe = /<[^>]*subfield[^>]*\bcode="([^"])"[^>]*>([\s\S]*?)<\/[^>]*subfield>/g;
    let subMatch: RegExpExecArray | null;
    while ((subMatch = subRe.exec(fieldMatch[1])) !== null) {
      subfields.push({ code: subMatch[1], value: xmlUnescape(subMatch[2]).trim() });
    }
    fields.push(subfields);
  }
  return fields;
}

function subfieldValue(fields: MarcSubfield[][], code: string): string | null {
  for (const field of fields) {
    const sub = field.find((entry) => entry.code === code);
    if (sub?.value) return sub.value;
  }
  return null;
}

// Shared UNIMARC parser (BnF and Sudoc both serve UNIMARC). The volume number
// lives in 225 $v (series), else 200 $h ("Vol. 1"), else 461 $v.
export function parseUnimarcRecord(record: string): IsbnMetadata | null {
  const titleFields = marcFields(record, "200");
  const title = subfieldValue(titleFields, "a");
  if (!title) return null;
  const subtitle = subfieldValue(titleFields, "e");
  const seriesFields = marcFields(record, "225");
  const series = seriesFields.find((field) => field.some((sub) => sub.code === "v" && sub.value));
  const numberSource =
    (series ? subfieldValue([series], "v") : null) ??
    subfieldValue(titleFields, "h") ??
    subfieldValue(marcFields(record, "461"), "v");
  const numberDigits = numberSource?.match(/\d+/);
  const parsedNumber = numberDigits ? Number(numberDigits[0]) : NaN;
  const authors = ["700", "701", "702"]
    .flatMap((tag) => marcFields(record, tag))
    .map((field) => {
      const last = subfieldValue([field], "a") ?? "";
      const first = subfieldValue([field], "b") ?? "";
      return first ? `${first} ${last}`.trim() : last;
    })
    .filter((author) => author);
  return {
    title: subtitle ? `${title} : ${subtitle}` : title,
    seriesTitle: series ? subfieldValue([series], "a") : null,
    number: Number.isInteger(parsedNumber) ? parsedNumber : null,
    authors,
    publisher: subfieldValue(marcFields(record, "210"), "c"),
    description: subfieldValue(marcFields(record, "330"), "a"),
    coverUrl: null,
  };
}

// BnF catalogue SRU: covers the French legal deposit, so French manga editions
// (Glénat, Kana, Pika, ...) are reliably present even when Google Books and
// OpenLibrary miss them. Try the dedicated EAN index first, then anywhere.
async function lookupBnf(isbn: string): Promise<IsbnMetadata | null> {
  for (const index of ["bib.ean", "bib.anywhere"]) {
    const query = encodeURIComponent(`${index} all "${isbn}"`);
    const xml = await fetchText(
      `https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=${query}&recordSchema=unimarcxchange&maximumRecords=5`,
    );
    if (!xml) continue;
    const recordRe = /<[^>]*recordData[^>]*>([\s\S]*?)<\/[^>]*recordData>/g;
    let recordMatch: RegExpExecArray | null;
    while ((recordMatch = recordRe.exec(xml)) !== null) {
      const metadata = parseUnimarcRecord(recordMatch[1]);
      if (metadata) return metadata;
    }
  }
  return null;
}

// Sudoc (French university libraries union catalogue): isbn2ppn maps the ISBN
// to a record id, then the UNIMARC XML of that record is parsed like BnF's.
async function lookupSudoc(isbn: string): Promise<IsbnMetadata | null> {
  const mapXml = await fetchText(`https://www.sudoc.fr/services/isbn2ppn/${isbn}`);
  const ppn = mapXml?.match(/<ppn>(\d+)<\/ppn>/)?.[1];
  if (!ppn) return null;
  const xml = await fetchText(`https://www.sudoc.fr/${ppn}.xml`);
  if (!xml) return null;
  return parseUnimarcRecord(xml);
}

export type AniListInfo = {
  coverUrl: string | null;
  totalVolumes: number | null;
};

type AniListMedia = {
  title?: { romaji?: string | null; native?: string | null } | null;
  volumes?: number | null;
  coverImage?: { extraLarge?: string | null; large?: string | null } | null;
};

// AniList has no ISBN index, so match by title; used as a cover fallback and
// as the only source for the published volume count ("volumes").
export async function lookupAniListInfo(title: string): Promise<AniListInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        query:
          "query ($search: String) { Page(perPage: 5) { media(search: $search, type: MANGA) { title { romaji native } volumes coverImage { extraLarge large } } } }",
        variables: { search: title },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: { Page?: { media?: AniListMedia[] } } };
    const media = data.data?.Page?.media ?? [];
    const wanted = title.trim().toLowerCase();
    const exact = media.find(
      (entry) =>
        entry.title?.romaji?.toLowerCase() === wanted ||
        entry.title?.native?.toLowerCase() === wanted,
    );
    const pick = exact ?? media.find((entry) => entry.coverImage?.extraLarge ?? entry.coverImage?.large);
    if (!pick) return null;
    return {
      coverUrl: pick.coverImage?.extraLarge ?? pick.coverImage?.large ?? null,
      totalVolumes: pick.volumes && pick.volumes > 0 ? pick.volumes : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// OpenLibrary serves a 1x1 GIF placeholder when it has no cover for an ISBN.
export async function probeIsbnCover(isbn: string): Promise<string | null> {
  const url = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`;
  const res = await fetchRaw(url, "image/*");
  if (!res) return null;
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/") || type.includes("gif")) return null;
  return url;
}

export async function lookupIsbn(isbn: string): Promise<IsbnMetadata | null> {
  const [google, openLibrary, bnf, sudoc] = await Promise.all([
    lookupGoogleBooks(isbn),
    lookupOpenLibrary(isbn),
    lookupBnf(isbn),
    lookupSudoc(isbn),
  ]);
  const primary = bnf ?? sudoc ?? google ?? openLibrary;
  if (!primary) return null;
  let coverUrl = primary.coverUrl ?? google?.coverUrl ?? openLibrary?.coverUrl ?? null;
  let totalVolumes = primary.totalVolumes ?? null;
  if (!coverUrl || !totalVolumes) {
    const aniList = await lookupAniListInfo(primary.seriesTitle ?? primary.title);
    if (!coverUrl) coverUrl = aniList?.coverUrl ?? null;
    if (!totalVolumes) totalVolumes = aniList?.totalVolumes ?? null;
  }
  return { ...primary, coverUrl, totalVolumes };
}
