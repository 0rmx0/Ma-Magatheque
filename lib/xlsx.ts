import * as XLSX from "xlsx";

export type ImportRow = {
  series: string;
  author?: string;
  publisher?: string;
  number?: number;
  isbn?: string;
  title?: string;
  coverUrl?: string;
  tags?: string[];
};

const SERIES_HEADERS = ["titre manga", "manga", "serie", "series", "nom", "titre serie"];
const AUTHOR_HEADERS = ["auteur", "auteurs", "author", "authors", "scenario"];
const ILLUSTRATOR_HEADERS = ["illustrateur", "illustrator", "dessinateur", "artist"];
const PUBLISHER_HEADERS = ["editeur fr", "editeur", "publisher"];
const ISBN_HEADERS = ["isbn", "ean", "ean 13", "code barre"];
const TITLE_HEADERS = ["titre", "title", "titre tome"];
const COVER_HEADERS = ["cover", "coverurl", "couverture", "image"];
const NUMBER_HEADERS = ["tome", "number", "numero", "num", "no", "n"];
const OWNED_HEADERS = [
  "dernier numero",
  "volumes possedes",
  "tomes possedes",
  "possedes",
  "owned",
  "owned volumes",
  "volumes owned",
  "collection",
  "tomes",
];
const TAG_FIELDS: Record<string, RowField> = {
  type: "type",
  genre: "genre",
  theme: "theme",
  themes: "theme",
  tags: "tags",
  categorie: "tags",
  category: "tags",
};

type RowField =
  | "series"
  | "author"
  | "illustrator"
  | "publisher"
  | "isbn"
  | "title"
  | "cover"
  | "number"
  | "owned"
  | "type"
  | "genre"
  | "theme"
  | "tags";

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function fieldForHeader(header: string): RowField | null {
  if (SERIES_HEADERS.includes(header)) return "series";
  if (AUTHOR_HEADERS.includes(header)) return "author";
  if (ILLUSTRATOR_HEADERS.includes(header)) return "illustrator";
  if (PUBLISHER_HEADERS.includes(header)) return "publisher";
  if (ISBN_HEADERS.includes(header)) return "isbn";
  if (TITLE_HEADERS.includes(header)) return "title";
  if (COVER_HEADERS.includes(header)) return "cover";
  if (NUMBER_HEADERS.includes(header)) return "number";
  if (OWNED_HEADERS.includes(header)) return "owned";
  return TAG_FIELDS[header] ?? null;
}

function cellString(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = String(value).trim();
  return text === "" ? undefined : text;
}

function parsePositiveInt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function expandVolumeNumbers(raw: string): number[] {
  if (/unique|one.?shot/i.test(raw)) return [1];
  const numbers = (raw.match(/\d+/g) ?? [])
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 999);
  return [...new Set(numbers)];
}

function parseTags(values: (string | undefined)[]): string[] {
  const tags: string[] = [];
  for (const value of values) {
    if (!value) continue;
    for (const part of value.split(/[,;|/]+/)) {
      const tag = part.trim();
      if (tag) tags.push(tag);
    }
  }
  return tags;
}

export function parseXlsx(base64: string): ImportRow[] {
  const workbook = XLSX.read(Buffer.from(base64, "base64"), { type: "buffer" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("Classeur vide");
  const sheet = workbook.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  if (aoa.length === 0) return [];
  const fields = (aoa[0] ?? []).map((header) => fieldForHeader(normalizeHeader(header)));
  const hasOwnedColumn = fields.includes("owned");

  const rows: ImportRow[] = [];
  for (const rawRow of aoa.slice(1)) {
    const record: Partial<Record<RowField, string>> = {};
    fields.forEach((field, index) => {
      if (field) record[field] = cellString(rawRow[index]) ?? "";
    });
    const series = record.series ?? "";
    if (!series) continue;
    const base: ImportRow = {
      series,
      author: record.author || record.illustrator || undefined,
      publisher: record.publisher || undefined,
      isbn: record.isbn || undefined,
      title: record.title || undefined,
      coverUrl: record.cover || undefined,
      tags: parseTags([record.tags, record.type, record.genre, record.theme]),
    };
    if (hasOwnedColumn) {
      for (const number of expandVolumeNumbers(record.owned ?? "")) {
        rows.push({ ...base, number });
      }
    } else {
      rows.push({ ...base, number: parsePositiveInt(record.number) });
    }
  }
  return rows;
}
