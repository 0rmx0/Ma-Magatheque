import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Prisma, Volume, Reader } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizeIsbn, lookupIsbn, probeIsbnCover } from "@/lib/isbn";
import { searchByTitle, type TitleSearchResult } from "@/lib/search";
import { extractTomeNumber } from "@/lib/series";
import { isSeriesComplete, missingVolumeNumbers } from "@/lib/volumes";
import { scanIsbn } from "@/lib/scan";
import { getAppVersion } from "@/lib/version";

type SeriesWithRelations = Prisma.SeriesGetPayload<{
  include: { volumes: true; readers: true };
}>;

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function serializeSeries(series: SeriesWithRelations) {
  return {
    id: series.id,
    title: series.title,
    author: series.author,
    publisher: series.publisher,
    coverUrl: series.coverUrl,
    summary: series.summary,
    tags: series.tags,
    status: series.status,
    totalVolumes: series.totalVolumes,
    complete: isSeriesComplete(series.volumes, series.totalVolumes),
    ownedVolumes: series.volumes.length,
    missingNumbers: missingVolumeNumbers(series.volumes),
    readers: series.readers.map((reader) => reader.name),
  };
}

function serializeVolume(volume: Volume) {
  return {
    id: volume.id,
    seriesId: volume.seriesId,
    number: volume.number,
    title: volume.title,
    isbn: volume.isbn,
    coverUrl: volume.coverUrl,
    source: volume.source,
    acquiredAt: volume.acquiredAt,
  };
}

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "ma-magatheque",
    version: getAppVersion(),
  });

  server.registerTool(
    "list_series",
    {
      title: "Lister les séries",
      description:
        "Liste les séries de la bibliothèque, avec pour chaque série le nombre de tomes possédés et les numéros manquants. Filtres optionnels : texte (titre/auteur/éditeur), tag, statut.",
      inputSchema: {
        query: z.string().optional(),
        tag: z.string().optional(),
        status: z.enum(["CONTINU", "STOP"]).optional(),
        limit: z.number().int().min(1).max(200).default(50),
      },
    },
    async ({ query, tag, status, limit }) => {
      const series = await prisma.series.findMany({
        where: {
          ...(query
            ? {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { author: { contains: query, mode: "insensitive" } },
                  { publisher: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
          ...(tag ? { tags: { has: tag } } : {}),
          ...(status ? { status } : {}),
        },
        include: {
          volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
          readers: { orderBy: { name: "asc" } },
        },
        orderBy: { title: "asc" },
        take: limit,
      });
      return json({ count: series.length, series: series.map(serializeSeries) });
    },
  );

  server.registerTool(
    "get_series",
    {
      title: "Détail d'une série",
      description:
        "Détail d'une série (par id ou par titre) avec la liste de ses tomes possédés, les numéros manquants et les lecteurs.",
      inputSchema: {
        id: z.string().cuid().optional(),
        title: z.string().optional(),
      },
    },
    async ({ id, title }) => {
      if (!id && !title) return failure("Indiquez « id » ou « title ».");
      const series = id
        ? await prisma.series.findUnique({
            where: { id },
            include: {
              volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
              readers: { orderBy: { name: "asc" } },
            },
          })
        : await prisma.series.findFirst({
            where: { title: { equals: title, mode: "insensitive" } },
            include: {
              volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
              readers: { orderBy: { name: "asc" } },
            },
          });
      if (!series) return failure("Série introuvable.");
      return json({
        ...serializeSeries(series),
        volumes: series.volumes.map(serializeVolume),
      });
    },
  );

  server.registerTool(
    "list_readers",
    {
      title: "Lister les lecteurs",
      description: "Liste les lecteurs et le nombre de séries qui leur sont affectées.",
      inputSchema: {},
    },
    async () => {
      const readers = await prisma.reader.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { series: true } } },
      });
      return json({
        readers: readers.map((reader: Reader & { _count: { series: number } }) => ({
          id: reader.id,
          name: reader.name,
          seriesCount: reader._count.series,
        })),
      });
    },
  );

  server.registerTool(
    "search_isbn",
    {
      title: "Métadonnées d'un ISBN",
      description:
        "Recherche les métadonnées d'un tome par ISBN (BnF, Sudoc, Google Books, OpenLibrary) sans rien ajouter à la bibliothèque. Indique aussi si le tome est déjà possédé.",
      inputSchema: {
        isbn: z.string().min(8).max(17),
      },
    },
    async ({ isbn: rawIsbn }) => {
      const isbn = normalizeIsbn(rawIsbn);
      if (!isbn) return failure("ISBN invalide (somme de contrôle).");
      const owned = await prisma.volume.findUnique({
        where: { isbn },
        include: { series: true },
      });
      const metadata = await lookupIsbn(isbn);
      const cover = (await probeIsbnCover(isbn)) ?? metadata?.coverUrl ?? null;
      if (!metadata) return failure(`Aucune métadonnée trouvée pour l'ISBN ${isbn}.`);
      return json({
        isbn,
        alreadyOwned: owned ? { seriesId: owned.seriesId, seriesTitle: owned.series.title } : false,
        metadata: { ...metadata, coverUrl: cover },
      });
    },
  );

  server.registerTool(
    "add_volume",
    {
      title: "Ajouter un tome manuellement",
      description:
        "Ajoute un tome à une série existante (par id ou par titre de série). L'ISBN est facultatif ; sans ISBN, une recherche par titre tente de retrouver les métadonnées du tome.",
      inputSchema: {
        seriesId: z.string().cuid().optional(),
        seriesTitle: z.string().optional(),
        number: z.number().int().positive().optional(),
        title: z.string().optional(),
        isbn: z.string().optional(),
      },
    },
    async ({ seriesId, seriesTitle, number, title, isbn: rawIsbn }) => {
      if (!seriesId && !seriesTitle) {
        return failure("Indiquez « seriesId » ou « seriesTitle ».");
      }
      const series = seriesId
        ? await prisma.series.findUnique({ where: { id: seriesId } })
        : await prisma.series.findFirst({
            where: { title: { equals: seriesTitle, mode: "insensitive" } },
          });
      if (!series) return failure("Série introuvable.");

      let isbn: string | null = null;
      if (rawIsbn) {
        isbn = normalizeIsbn(rawIsbn);
        if (!isbn) return failure("ISBN invalide.");
        const duplicate = await prisma.volume.findUnique({ where: { isbn } });
        if (duplicate) {
          return failure("Un tome avec cet ISBN existe déjà dans la bibliothèque.");
        }
      }

      // No ISBN: fall back to a title search so the volume still gets metadata
      // (number, title, cover) and the series gets any missing fields.
      let matched: TitleSearchResult | null = null;
      if (!isbn && title) {
        const results = await searchByTitle(title);
        matched = results[0] ?? null;
        console.log(
          `[mcp] add_volume title-search "${title}" -> ${matched ? `match (${matched.source})` : "no match"}`,
        );
      }

      const volume = await prisma.volume.create({
        data: {
          seriesId: series.id,
          number:
            number ??
            matched?.number ??
            (title ? extractTomeNumber(title) : null),
          title: title || matched?.title || null,
          isbn,
          coverUrl: matched?.coverUrl || null,
          source: "MANUAL",
        },
      });

      if (matched) {
        await prisma.series.update({
          where: { id: series.id },
          data: {
            author: series.author ?? (matched.authors.join(", ") || null),
            publisher: series.publisher ?? matched.publisher,
            coverUrl: series.coverUrl ?? matched.coverUrl,
            summary: series.summary ?? matched.description,
            totalVolumes: series.totalVolumes ?? matched.totalVolumes ?? null,
          },
        });
      }

      return json({ volume: serializeVolume(volume), seriesTitle: series.title });
    },
  );

  server.registerTool(
    "add_volume_by_isbn",
    {
      title: "Ajouter un tome par ISBN (scan)",
      description:
        "Ajoute un tome à partir de son ISBN (EAN-13 du code-barres) : métadonnées récupérées automatiquement (BnF/Sudoc/Google Books/OpenLibrary), série créée ou complétée, tome rattaché à « seriesId » si fourni.",
      inputSchema: {
        isbn: z.string().min(8).max(17),
        seriesId: z.string().cuid().optional(),
      },
    },
    async ({ isbn, seriesId }) => {
      const result = await scanIsbn(isbn, seriesId);
      if (!result.ok) return failure(result.error);
      return json({
        series: { id: result.series.id, title: result.series.title },
        volume: serializeVolume(result.volume),
      });
    },
  );

  server.registerTool(
    "delete_volume",
    {
      title: "Supprimer un tome",
      description:
        "Supprime un tome de la bibliothèque : par « id » du tome, par « isbn », ou par « number » dans une série indiquée par « seriesId » ou « seriesTitle ».",
      inputSchema: {
        id: z.string().cuid().optional(),
        isbn: z.string().optional(),
        seriesId: z.string().cuid().optional(),
        seriesTitle: z.string().optional(),
        number: z.number().int().positive().optional(),
      },
    },
    async ({ id, isbn: rawIsbn, seriesId, seriesTitle, number }) => {
      let volume: (Volume & { series: { id: string; title: string } }) | null = null;

      if (id) {
        volume = await prisma.volume.findUnique({
          where: { id },
          include: { series: { select: { id: true, title: true } } },
        });
      } else if (rawIsbn) {
        const isbn = normalizeIsbn(rawIsbn);
        if (!isbn) return failure("ISBN invalide (somme de contrôle).");
        volume = await prisma.volume.findUnique({
          where: { isbn },
          include: { series: { select: { id: true, title: true } } },
        });
      } else if (number && (seriesId || seriesTitle)) {
        const series = seriesId
          ? await prisma.series.findUnique({ where: { id: seriesId } })
          : await prisma.series.findFirst({
              where: { title: { equals: seriesTitle, mode: "insensitive" } },
            });
        if (!series) return failure("Série introuvable.");
        volume = await prisma.volume.findFirst({
          where: { seriesId: series.id, number },
          include: { series: { select: { id: true, title: true } } },
        });
      } else {
        return failure("Indiquez « id », ou « isbn », ou « number » avec « seriesId »/« seriesTitle ».");
      }

      if (!volume) return failure("Tome introuvable.");

      await prisma.volume.delete({ where: { id: volume.id } });
      console.log(
        `[mcp] delete_volume id=${volume.id} series=${volume.seriesId} number=${volume.number ?? "?"}`,
      );
      return json({
        deleted: serializeVolume(volume),
        series: { id: volume.series.id, title: volume.series.title },
      });
    },
  );

  return server;
}
