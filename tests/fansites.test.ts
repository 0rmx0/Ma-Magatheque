import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseMangaNewsDetails,
  parseMangaNewsSearch,
  parseMangaNewsSeriesPage,
  parseMangaNewsVolumeLinks,
  parseNautiljonDetails,
  parseNautiljonSearch,
  parseNautiljonSeriesPage,
  parseNautiljonVolumeLinks,
} from "../lib/fansites.ts";

const NAUTILJON_SEARCH_HTML = `
<ul class="list">
  <li>
    <a href="/mangas/one+piece.html" title="One Piece">
      <img src="https://www.nautiljon.com/images/manga/00/11/mini/one_piece_11.webp?11795881607" alt="One Piece" />
      <span>One Piece</span>
    </a>
    <p>One Piece est un manga, de type shônen, signé Oda Eiichiro, publié en 1997, originaire du Japon, en 113 tomes chez Glénat (en cours), mélant action, aventure.</p>
  </li>
  <li>
    <a href="/mangas/number.html">
      <img src="/images/manga/00/21/mini/number_712.webp?11647777234" alt="Number" />
      Number
    </a>
    <p>Number est un manga, de type shônen, signé Tsubaki Kawori, publication : 2008, originaire du Japon, en 7 tomes chez Soleil (terminé), mélant action.</p>
  </li>
  <li>
    <a href="/mangas/one+piece/volume-1,98.html">One Piece Vol. 1</a>
  </li>
  <li>
    <a href="/mangas/one+piece.html">One Piece (doublon de lien)</a>
  </li>
</ul>`;

const NAUTILJON_SERIES_HTML = `
<html><head>
<title>One Piece - Nautiljon</title>
<meta name="description" content="One Piece est un manga, de type shônen, signé Oda Eiichiro, publié en 1997, originaire du Japon, en 113 tomes chez Glénat (en cours), mélant action, aventure." />
<meta property="og:title" content="One Piece" />
<meta property="og:image" content="https://www.nautiljon.com/images/manga/00/11/one_piece_11.webp" />
</head><body>...</body></html>`;

const NAUTILJON_ISBN_HTML = `
<div class="results">
  <a href="/mangas/one+piece/volume-91,12345.html">
    <img src="https://www.nautiljon.com/images/manga_volumes/01/23/mini/12345.webp" alt="" />
    One Piece Vol. 91
  </a>
  <p>EAN 9782344519894 — One Piece Vol. 91, Glénat.</p>
</div>`;

const MANGA_NEWS_SEARCH_HTML = `
<div class="resultats">
  <a href="https://www.manga-news.com/index.php/serie/One-piece-Edition-originale">
    <img src="https://www.manga-news.com/public/images/series/.one-piece-manga-1-glenat_medium.webp" alt="One Piece" />
    One Piece - Edition originale
  </a>
  <a href="/index.php/serie/editions/One-piece-Edition-originale">Editions</a>
  <a href="/manga/Eden">Eden</a>
</div>`;

const MANGA_NEWS_SERIES_HTML = `
<html><head>
<title>One Piece - Manga série - Manga news</title>
<meta name="description" content="One Piece est un manga shonen créé en 1997 par Eiichirô ODA, édité par Glénat (Shonen) prépublié dans Shônen Jump -" />
<meta property="og:title" content="One Piece" />
<meta property="og:image" content="https://www.manga-news.com/public/images/series/.one-piece-manga-1-glenat.webp" />
</head><body>...</body></html>`;

const MANGA_NEWS_ISBN_HTML = `
<div>
  <a href="/manga/One-Piece/vol-91">One Piece vol. 91</a>
  <p>ISBN 9782344519894</p>
</div>`;

test("parseNautiljonDetails extrait auteurs, éditeur VF et nombre de tomes", () => {
  const details = parseNautiljonDetails(
    "Number est un manga, de type shônen, signé Tsubaki Kawori, publication : 2008, originaire du Japon, en 7 tomes chez Soleil (terminé), mélant action.",
  );
  assert.deepEqual(details.authors, ["Tsubaki Kawori"]);
  assert.equal(details.publisher, "Soleil");
  assert.equal(details.totalVolumes, 7);
});

test("parseNautiljonDetails gère plusieurs auteurs", () => {
  const details = parseNautiljonDetails(
    "La Petite faiseuse de livres est un manga, signé Suzuka (mangaka) et Miya Kazuki, publication : 2015, en 7 tomes chez Ototo (terminé).",
  );
  assert.deepEqual(details.authors, ["Suzuka (mangaka)", "Miya Kazuki"]);
  assert.equal(details.publisher, "Ototo");
});

test("parseNautiljonSearch extrait les séries (liens, couvertures, détails)", () => {
  const results = parseNautiljonSearch(NAUTILJON_SEARCH_HTML);
  assert.equal(results.length, 2);
  const onePiece = results[0];
  assert.equal(onePiece.title, "One Piece");
  assert.equal(onePiece.source, "Nautiljon");
  assert.equal(onePiece.seriesTitle, "One Piece");
  assert.equal(onePiece.publisher, "Glénat");
  assert.equal(onePiece.totalVolumes, 113);
  assert.deepEqual(onePiece.authors, ["Oda Eiichiro"]);
  assert.equal(
    onePiece.coverUrl,
    "https://www.nautiljon.com/images/manga/00/11/one_piece_11.webp?11795881607",
  );
  const number = results[1];
  assert.equal(number.title, "Number");
  assert.equal(number.publisher, "Soleil");
  assert.equal(number.totalVolumes, 7);
  assert.equal(
    number.coverUrl,
    "https://www.nautiljon.com/images/manga/00/21/number_712.webp?11647777234",
  );
});

test("parseNautiljonSeriesPage lit les métadonnées og/meta", () => {
  const series = parseNautiljonSeriesPage(NAUTILJON_SERIES_HTML);
  assert.ok(series);
  assert.equal(series.title, "One Piece");
  assert.equal(series.publisher, "Glénat");
  assert.equal(series.totalVolumes, 113);
  assert.deepEqual(series.authors, ["Oda Eiichiro"]);
  assert.equal(series.coverUrl, "https://www.nautiljon.com/images/manga/00/11/one_piece_11.webp");
});

test("parseNautiljonVolumeLinks extrait les tomes (slug, numéro, titre, couverture)", () => {
  const links = parseNautiljonVolumeLinks(NAUTILJON_ISBN_HTML);
  assert.equal(links.length, 1);
  assert.equal(links[0].slug, "one+piece");
  assert.equal(links[0].number, 91);
  assert.equal(links[0].title, "One Piece Vol. 91");
  assert.equal(
    links[0].coverUrl,
    "https://www.nautiljon.com/images/manga_volumes/01/23/12345.webp",
  );
});

test("parseMangaNewsDetails extrait auteurs et éditeur", () => {
  const details = parseMangaNewsDetails(
    "One Piece est un manga shonen créé en 1997 par Eiichirô ODA, édité par Glénat (Shonen) prépublié dans Shônen Jump -",
  );
  assert.deepEqual(details.authors, ["Eiichirô ODA"]);
  assert.equal(details.publisher, "Glénat");
});

test("parseMangaNewsSearch extrait les séries sans les sous-pages", () => {
  const results = parseMangaNewsSearch(MANGA_NEWS_SEARCH_HTML);
  assert.equal(results.length, 2);
  assert.equal(results[0].title, "One Piece - Edition originale");
  assert.equal(results[0].source, "Manga-News");
  assert.equal(
    results[0].coverUrl,
    "https://www.manga-news.com/public/images/series/.one-piece-manga-1-glenat_medium.webp",
  );
  assert.equal(results[1].title, "Eden");
});

test("parseMangaNewsSeriesPage lit les métadonnées og/meta", () => {
  const series = parseMangaNewsSeriesPage(MANGA_NEWS_SERIES_HTML);
  assert.ok(series);
  assert.equal(series.title, "One Piece");
  assert.equal(series.publisher, "Glénat");
  assert.deepEqual(series.authors, ["Eiichirô ODA"]);
  assert.equal(
    series.coverUrl,
    "https://www.manga-news.com/public/images/series/.one-piece-manga-1-glenat.webp",
  );
});

test("parseMangaNewsVolumeLinks extrait les tomes /manga/<slug>/vol-<n>", () => {
  const links = parseMangaNewsVolumeLinks(MANGA_NEWS_ISBN_HTML);
  assert.equal(links.length, 1);
  assert.equal(links[0].slug, "One-Piece");
  assert.equal(links[0].number, 91);
  assert.equal(links[0].title, "One Piece vol. 91");
});

test("les parseurs renvoient un résultat vide sur du HTML inattendu", () => {
  assert.deepEqual(parseNautiljonSearch("<html><body>404</body></html>"), []);
  assert.deepEqual(parseMangaNewsSearch("<html><body>rien</body></html>"), []);
  assert.equal(parseNautiljonSeriesPage("<html></html>"), null);
  assert.equal(parseMangaNewsSeriesPage("<html></html>"), null);
  assert.deepEqual(parseNautiljonVolumeLinks(""), []);
  assert.deepEqual(parseMangaNewsVolumeLinks(""), []);
});
