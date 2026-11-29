export type IsbnMetadata = {
  title: string;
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

async function fetchJson(url: string, timeoutMs = 8000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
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

export async function lookupIsbn(isbn: string): Promise<IsbnMetadata | null> {
  const [google, openLibrary] = await Promise.all([lookupGoogleBooks(isbn), lookupOpenLibrary(isbn)]);
  return google ?? openLibrary;
}
