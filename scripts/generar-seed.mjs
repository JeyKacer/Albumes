// Genera seed.sql y datos/instalacion.js a partir de data/albums.txt y schema.sql.
// datos/instalacion.js es lo que usa el sitio para crear las tablas y cargar el catálogo solo, al arrancar.
// Es seguro volver a correrlo: los álbumes que ya existen se actualizan sin perder puntajes.
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { leerCatalogo } from './leer-catalogo.mjs';
import { REGIONES } from './paises.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const albums = leerCatalogo(join(raiz, 'data', 'albums.txt'));
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Enlaces directos y tapas precalculados (los genera scripts/resolver_ytmusic.py).
const rutaEnlaces = join(raiz, 'data', 'enlaces.json');
const enlaces = existsSync(rutaEnlaces) ? JSON.parse(readFileSync(rutaEnlaces, 'utf8')) : {};
const qn = (s) => (s ? q(s) : 'NULL');
for (const a of albums) {
  const e = enlaces[`${a.artist}|${a.title}`] || {};
  a.ytmusic = e.ytmusic || null;
  a.cover = e.cover || null;
}

const filas = albums.map(
  (a) =>
    `INSERT INTO albums (artist, title, year, country, code, region, genre, ytmusic_url, cover_url) VALUES (${q(a.artist)}, ${q(a.title)}, ${a.year}, ${q(a.country)}, ${q(a.code)}, ${q(a.region)}, ${q(a.genre)}, ${qn(a.ytmusic)}, ${qn(a.cover)})\n` +
    `  ON CONFLICT(artist, title) DO UPDATE SET year=excluded.year, country=excluded.country, code=excluded.code, region=excluded.region, genre=excluded.genre, ytmusic_url=excluded.ytmusic_url, cover_url=COALESCE(excluded.cover_url, albums.cover_url);`
);
writeFileSync(join(raiz, 'seed.sql'), filas.join('\n') + '\n');

// Módulo que importa la función: esquema + catálogo en pocas sentencias grandes.
const esquema = readFileSync(join(raiz, 'schema.sql'), 'utf8')
  .replace(/--.*$/gm, '')
  .split(';')
  .map((x) => x.replace(/\s+/g, ' ').trim())
  .filter(Boolean);
// Cambios sobre tablas que ya existen. Si la columna ya está, el error se ignora al instalar.
const migraciones = [
  'ALTER TABLE albums ADD COLUMN apple_url TEXT',
  'ALTER TABLE albums ADD COLUMN cover_url TEXT',
  'ALTER TABLE albums ADD COLUMN links_checked INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE albums ADD COLUMN ytmusic_url TEXT',
  'ALTER TABLE albums ADD COLUMN activo INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE albums ADD COLUMN cat_version TEXT',
];
const version = createHash('sha1').update(JSON.stringify([esquema, migraciones, albums])).digest('hex').slice(0, 12);

const POR_TANDA = 80; // cada sentencia debe quedar bien por debajo de los 100 KB que admite D1
const catalogo = [];
for (let i = 0; i < albums.length; i += POR_TANDA) {
  const valores = albums
    .slice(i, i + POR_TANDA)
    .map((a) => `(${q(a.artist)},${q(a.title)},${a.year},${q(a.country)},${q(a.code)},${q(a.region)},${q(a.genre)},${qn(a.ytmusic)},${qn(a.cover)},1,${q(version)})`)
    .join(',');
  catalogo.push(
    `INSERT INTO albums (artist,title,year,country,code,region,genre,ytmusic_url,cover_url,activo,cat_version) VALUES ${valores} ` +
      `ON CONFLICT(artist,title) DO UPDATE SET year=excluded.year,country=excluded.country,code=excluded.code,region=excluded.region,genre=excluded.genre,ytmusic_url=excluded.ytmusic_url,cover_url=COALESCE(excluded.cover_url, albums.cover_url),activo=1,cat_version=excluded.cat_version`
  );
}
mkdirSync(join(raiz, 'datos'), { recursive: true });
writeFileSync(
  join(raiz, 'datos', 'instalacion.js'),
  `// GENERADO por "npm run seed" — no editar a mano.\nexport const VERSION = ${JSON.stringify(version)};\nexport const ESQUEMA = ${JSON.stringify(esquema, null, 1)};\nexport const MIGRACIONES = ${JSON.stringify(migraciones, null, 1)};\nexport const CATALOGO = ${JSON.stringify(catalogo)};\n`
);

console.log(`seed.sql y datos/instalacion.js generados (versión ${version})`);
console.log(`  ${albums.filter((a) => a.ytmusic).length} con enlace directo a YouTube Music, ${albums.filter((a) => a.cover).length} con tapa`);
console.log(`seed.sql generado con ${albums.length} álbumes de ${new Set(albums.map((a) => a.code)).size} países`);
for (const r of REGIONES) console.log(`  ${String(albums.filter((a) => a.region === r).length).padStart(4)}  ${r}`);
