// Compara el año de cada álbum del catálogo con MusicBrainz y lista las diferencias.
// Uso: npm run verificar   (tarda ~1 segundo por álbum: MusicBrainz pide como máximo 1 consulta por segundo)
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { leerCatalogo } from './leer-catalogo.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const albums = leerCatalogo(join(raiz, 'data', 'albums.txt'));
const esc = (s) => s.replace(/(["\\])/g, '\\$1');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

let distintos = 0, sinDatos = 0;
for (const a of albums) {
  const partes = [`releasegroup:"${esc(a.title)}"`];
  if (a.artist !== 'Varios artistas') partes.push(`artist:"${esc(a.artist)}"`);
  const url = `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(partes.join(' AND '))}&fmt=json&limit=1`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'AtlasDeDiscos/0.1 (verificacion de catalogo)' } });
    const g = (await r.json())['release-groups']?.[0];
    const anio = Number(g?.['first-release-date']?.slice(0, 4));
    if (!g || g.score < 85 || !anio) {
      sinDatos++;
      console.log(`?  ${a.artist} – ${a.title}: no encontrado`);
    } else if (anio !== a.year) {
      distintos++;
      console.log(`≠  ${a.artist} – ${a.title}: catálogo ${a.year}, MusicBrainz ${anio}`);
    }
  } catch (e) {
    console.log(`!  ${a.artist} – ${a.title}: ${e.message}`);
  }
  await esperar(1100);
}
console.log(`\n${albums.length} álbumes revisados, ${distintos} con año distinto, ${sinDatos} no encontrados.`);
