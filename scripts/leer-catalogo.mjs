import { readFileSync } from 'node:fs';
import { PAISES } from './paises.mjs';

// Lee data/albums.txt y devuelve los álbumes validados.
export function leerCatalogo(ruta) {
  const errores = [];
  const vistos = new Set();
  const albums = [];
  readFileSync(ruta, 'utf8').split('\n').forEach((linea, i) => {
    const l = linea.trim();
    if (!l || l.startsWith('#')) return;
    const p = l.split(' | ').map((s) => s.trim());
    const n = i + 1;
    if (p.length !== 5) return errores.push(`Línea ${n}: se esperaban 5 campos y hay ${p.length}`);
    const [artist, title, y, code, genre] = p;
    const year = Number(y);
    if (!Number.isInteger(year) || year < 1900 || year > 2100) return errores.push(`Línea ${n}: año inválido "${y}"`);
    if (!PAISES[code]) return errores.push(`Línea ${n}: código de país desconocido "${code}" (agregalo en scripts/paises.mjs)`);
    const clave = `${artist}|${title}`.toLowerCase();
    if (vistos.has(clave)) return errores.push(`Línea ${n}: repetido "${artist} – ${title}"`);
    vistos.add(clave);
    const [country, region] = PAISES[code];
    albums.push({ artist, title, year, code, country, region, genre });
  });
  if (errores.length) {
    console.error(errores.join('\n'));
    process.exit(1);
  }
  return albums;
}
