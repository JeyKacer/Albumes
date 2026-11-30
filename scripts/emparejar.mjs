// Empareja un disco del catálogo con los resultados de búsqueda de la tienda de Apple.
// Se usa al precalcular enlaces y tapas (no corre en el sitio).
const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const sinParentesis = (s) => String(s || '').replace(/\s*[([].*?[)\]]\s*/g, ' ');
const otraEscritura = (s) => /\p{L}/u.test(String(s || '').replace(/\p{Script=Latin}/gu, ''));
const artistaPrincipal = (a) => a.split(/ & | y | et le | and |, /i)[0];

// Elige, entre los resultados de la tienda, el que corresponde al disco del catálogo (o ninguno).
export function elegirDeItunes(album, results) {
  const varios = album.artist === 'Varios artistas';
  const artista = norm(artistaPrincipal(album.artist));
  const titulo = norm(sinParentesis(album.title)); // sin aclaraciones entre paréntesis
  const tituloCompleto = norm(album.title);
  const otraEdicion = /\d|\b(vol|volume|pt|part|live|vivo|remix|ii|iii)\b/; // lo que sobra no puede ser otro volumen o un vivo
  let mejor = null;
  let mejorPuntos = 0;
  for (const r of results || []) {
    const nombre = r.collectionName || '';
    if (/ - (Single|EP)$/i.test(nombre)) continue;
    const ra = norm(r.artistName);
    const rt = norm(sinParentesis(nombre));
    const rtCompleto = norm(nombre);
    const artistaOk = varios || (ra && (ra.includes(artista) || (ra.length >= 3 && artista.includes(ra))));
    if (!artistaOk) continue;
    const anio = Number((r.releaseDate || '').slice(0, 4));
    let puntos = 0;
    if (rtCompleto === tituloCompleto || rt === tituloCompleto) puntos = 100;
    else if (titulo !== tituloCompleto && rtCompleto.includes(tituloCompleto)) puntos = 90;
    else if (rt && rt === titulo) puntos = titulo === tituloCompleto ? 100 : 80;
    else if (rt && titulo && rt.startsWith(titulo + ' ') && !otraEdicion.test(rt.slice(titulo.length))) puntos = 70;
    else if (rt.length >= 6 && titulo.startsWith(rt + ' ')) puntos = 70;
    else if (!varios && anio === album.year && otraEscritura(nombre)) puntos = 50; // título en su escritura original
    if (!puntos) continue;
    if (anio === album.year) puntos += 10;
    puntos += Math.min(r.trackCount || 0, 9) / 10;
    if (puntos > mejorPuntos) {
      mejor = r;
      mejorPuntos = puntos;
    }
  }
  return mejor;
}
