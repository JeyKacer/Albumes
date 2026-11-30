// API de Atlas de Discos — Cloudflare Pages Functions + D1
import { VERSION, ESQUEMA, MIGRACIONES, CATALOGO } from '../../datos/instalacion.js';

const SESSION_DAYS = 60;
const MAX_GROUP_MEMBERS = 40;
const enc = new TextEncoder();

// ───────── utilidades
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hashPassword(password, saltB64) {
  const salt = saltB64 ? fromB64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return { hash: toB64(bits), salt: toB64(salt) };
}

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const sha256Hex = async (s) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

function randomCode(len = 8) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I
  return [...crypto.getRandomValues(new Uint8Array(len))].map((b) => alphabet[b % alphabet.length]).join('');
}

function validTz(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function localDay(tz, request, env) {
  // Solo para pruebas locales: permite simular otro día.
  if (env.DEV_DAY_OVERRIDE === '1') {
    const d = request.headers.get('x-debug-day');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: validTz(tz) ? tz : 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const stars = (halves) => (halves == null ? null : halves / 2);

function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

// ───────── instalación automática
// La primera vez (o cuando cambia el catálogo) crea las tablas y carga los discos.
// Se comprueba una sola vez por arranque del Worker.
let instalacion = null;
function prepararBase(env) {
  return (instalacion ??= instalar(env).catch((e) => {
    instalacion = null;
    throw e;
  }));
}
async function instalar(env) {
  let actual = null;
  try {
    actual = (await env.DB.prepare("SELECT value FROM meta WHERE key = 'version'").first())?.value;
  } catch {
    /* la tabla meta todavía no existe */
  }
  if (actual === VERSION) return;
  await env.DB.batch(ESQUEMA.map((sql) => env.DB.prepare(sql)));
  for (const sql of MIGRACIONES) {
    try {
      await env.DB.prepare(sql).run();
    } catch {
      /* la columna ya existe */
    }
  }
  for (const sql of CATALOGO) await env.DB.prepare(sql).run();
  await env.DB.prepare("INSERT INTO meta (key, value) VALUES ('version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(VERSION).run();
}

// ───────── sesión
async function currentUser(request, env) {
  const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(request.headers.get('cookie') || '');
  if (!m) return null;
  return env.DB.prepare(
    `SELECT u.id, u.username, u.tz, u.group_id FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
  )
    .bind(await sha256Hex(m[1]))
    .first();
}

async function startSession(request, env, userId) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', ?))`)
    .bind(await sha256Hex(token), userId, `+${SESSION_DAYS} days`)
    .run();
  return sessionCookie(request, token, SESSION_DAYS * 86400);
}

// ───────── tapas (MusicBrainz + Cover Art Archive)
async function ensureCover(env, album) {
  if (album.cover_checked) return;
  const q = (s) => s.replace(/(["\\])/g, '\\$1');
  const parts = [`releasegroup:"${q(album.title)}"`];
  if (album.artist !== 'Varios artistas') parts.push(`artist:"${q(album.artist)}"`);
  try {
    const r = await fetch(
      `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(parts.join(' AND '))}&fmt=json&limit=1`,
      { headers: { 'User-Agent': `AtlasDeDiscos/0.1 (${env.CONTACTO || 'sin contacto'})`, accept: 'application/json' }, signal: AbortSignal.timeout(2500) }
    );
    if (!r.ok) return; // se reintenta la próxima vez
    const g = (await r.json())['release-groups']?.[0];
    album.mbid = g && g.score >= 85 ? g.id : null;
    album.cover_checked = 1;
    await env.DB.prepare('UPDATE albums SET mbid = ?, cover_checked = 1 WHERE id = ?').bind(album.mbid, album.id).run();
  } catch {
    /* sin red o timeout: se reintenta la próxima vez */
  }
}

// ───────── enlace directo y tapa (búsqueda pública de la tienda de Apple)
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

async function buscarEnItunes(params) {
  const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ entity: 'album', country: 'US', ...params }), {
    signal: AbortSignal.timeout(2500),
  });
  if (!r.ok) throw new Error('itunes ' + r.status);
  return (await r.json()).results || [];
}

async function ensureLinks(env, album) {
  if (album.links_checked) return;
  try {
    const varios = album.artist === 'Varios artistas';
    let hit = elegirDeItunes(album, await buscarEnItunes({ term: varios ? album.title : `${album.artist} ${album.title}`, limit: '10' }));
    if (!hit && !varios) hit = elegirDeItunes(album, await buscarEnItunes({ term: artistaPrincipal(album.artist), limit: '50' }));
    album.apple_url = hit?.collectionViewUrl ? hit.collectionViewUrl.split('?')[0] : null;
    album.cover_url = hit?.artworkUrl100 ? hit.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : null;
    album.links_checked = 1;
    await env.DB.prepare('UPDATE albums SET apple_url = ?, cover_url = ?, links_checked = 1 WHERE id = ?')
      .bind(album.apple_url, album.cover_url, album.id)
      .run();
  } catch {
    /* sin red, timeout o límite de consultas: se reintenta la próxima vez */
  }
}

// Completa enlace y tapa del disco; MusicBrainz queda como respaldo para la tapa.
async function completar(env, album) {
  await ensureLinks(env, album);
  if (!album.cover_url) await ensureCover(env, album);
}

// En segundo plano, va resolviendo de a un disco pendiente para que el catálogo se complete solo.
async function calentar(env) {
  const a = await env.DB.prepare('SELECT * FROM albums WHERE links_checked = 0 ORDER BY RANDOM() LIMIT 1').first();
  if (a) await ensureLinks(env, a);
}

const albumOut = (a) => ({
  id: a.id,
  artist: a.artist,
  title: a.title,
  year: a.year,
  country: a.country,
  code: a.code,
  region: a.region,
  genre: a.genre,
  cover: a.cover_url || (a.mbid ? `https://coverartarchive.org/release-group/${a.mbid}/front-500` : null),
  links: { apple: a.apple_url || null },
});

const assignmentOut = (a) =>
  a && { id: a.id, day: a.day, rating: stars(a.rating), review: a.review || '', skipped: !!a.skipped, done: a.rating != null || !!a.skipped };

// ───────── álbum del día
async function ensureToday(request, env, user) {
  const DB = env.DB;
  const group = user.group_id ? await DB.prepare('SELECT * FROM groups WHERE id = ?').bind(user.group_id).first() : null;
  const day = localDay(group ? group.tz : user.tz, request, env);
  let albumId;

  if (group) {
    let gd = await DB.prepare('SELECT album_id FROM group_days WHERE group_id = ? AND day = ?').bind(group.id, day).first();
    if (!gd) {
      // Un álbum que nadie del grupo haya recibido todavía; si no queda ninguno, uno que el grupo no haya compartido.
      const pick =
        (await DB.prepare(
          `SELECT id FROM albums
           WHERE id NOT IN (SELECT album_id FROM assignments WHERE user_id IN (SELECT id FROM users WHERE group_id = ?1))
             AND id NOT IN (SELECT album_id FROM group_days WHERE group_id = ?1)
           ORDER BY RANDOM() LIMIT 1`
        )
          .bind(group.id)
          .first()) ||
        (await DB.prepare(`SELECT id FROM albums WHERE id NOT IN (SELECT album_id FROM group_days WHERE group_id = ?) ORDER BY RANDOM() LIMIT 1`)
          .bind(group.id)
          .first());
      if (!pick) return { day, group, finished: true };
      await DB.prepare('INSERT OR IGNORE INTO group_days (group_id, day, album_id) VALUES (?, ?, ?)').bind(group.id, day, pick.id).run();
      gd = await DB.prepare('SELECT album_id FROM group_days WHERE group_id = ? AND day = ?').bind(group.id, day).first();
    }
    albumId = gd.album_id;
    await DB.prepare('INSERT OR IGNORE INTO assignments (user_id, album_id, day, group_id) VALUES (?, ?, ?, ?)')
      .bind(user.id, albumId, day, group.id)
      .run();
  } else {
    const existing = await DB.prepare('SELECT album_id FROM assignments WHERE user_id = ? AND day = ? ORDER BY id DESC LIMIT 1')
      .bind(user.id, day)
      .first();
    if (existing) albumId = existing.album_id;
    else {
      const pick = await DB.prepare(
        `SELECT id FROM albums WHERE id NOT IN (SELECT album_id FROM assignments WHERE user_id = ?) ORDER BY RANDOM() LIMIT 1`
      )
        .bind(user.id)
        .first();
      if (!pick) return { day, group, finished: true };
      albumId = pick.id;
      await DB.prepare('INSERT OR IGNORE INTO assignments (user_id, album_id, day) VALUES (?, ?, ?)').bind(user.id, albumId, day).run();
    }
  }

  const album = await DB.prepare('SELECT * FROM albums WHERE id = ?').bind(albumId).first();
  const assignment = await DB.prepare('SELECT * FROM assignments WHERE user_id = ? AND album_id = ?').bind(user.id, albumId).first();
  return { day, group, album, assignment };
}

// Puntajes del resto del grupo para un álbum. Se ocultan hasta que quien mira puntúe.
async function groupRatings(env, user, albumId, viewerDone) {
  const { results } = await env.DB.prepare(
    `SELECT u.username, a.rating, a.skipped FROM users u
     LEFT JOIN assignments a ON a.user_id = u.id AND a.album_id = ?
     WHERE u.group_id = ? ORDER BY u.username`
  )
    .bind(albumId, user.group_id)
    .all();
  return results.map((r) => {
    const done = r.rating != null || !!r.skipped;
    const own = r.username.toLowerCase() === user.username.toLowerCase();
    return { username: r.username, done, skipped: done && (viewerDone || own) ? !!r.skipped : null, rating: viewerDone || own ? stars(r.rating) : null };
  });
}

// ───────── rutas
const routes = {
  'GET resumen': async ({ env }) => {
    const { results } = await env.DB.prepare('SELECT region, COUNT(*) AS n, COUNT(DISTINCT code) AS paises FROM albums GROUP BY region ORDER BY n DESC').all();
    const tot = await env.DB.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT code) AS paises FROM albums').first();
    return json({ total: tot.n, paises: tot.paises, regiones: results });
  },

  // Diagnóstico temporal de las consultas externas (sin datos privados).
  'GET diag': async () => {
    const probar = async (url, init) => {
      const t = Date.now();
      try {
        const r = await fetch(url, { ...init, signal: AbortSignal.timeout(6000) });
        const texto = await r.text();
        return { status: r.status, ms: Date.now() - t, tipo: r.headers.get('content-type'), inicio: texto.slice(0, 160) };
      } catch (e) {
        return { error: String(e), ms: Date.now() - t };
      }
    };
    return json({
      itunes: await probar('https://itunes.apple.com/search?term=Souad+Massi+Deb&entity=album&limit=3&country=US'),
      musicbrainz: await probar('https://musicbrainz.org/ws/2/release-group/?query=releasegroup%3A%22Artaud%22&fmt=json&limit=1', {
        headers: { 'User-Agent': 'AtlasDeDiscos/0.1 (diagnostico)', accept: 'application/json' },
      }),
      deezer: await probar('https://api.deezer.com/search/album?q=Souad%20Massi&limit=1'),
    });
  },

  'POST registro': async ({ request, env }) => {
    const b = await readBody(request);
    const username = String(b.username || '').trim();
    const password = String(b.password || '');
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) fail(400, 'El usuario debe tener entre 3 y 20 letras, números o guiones bajos.');
    if (password.length < 8 || password.length > 200) fail(400, 'La contraseña debe tener al menos 8 caracteres.');
    const tz = validTz(b.tz) ? b.tz : 'UTC';
    if (await env.DB.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first()) fail(409, 'Ese nombre de usuario ya está en uso.');
    const { hash, salt } = await hashPassword(password);
    const res = await env.DB.prepare('INSERT INTO users (username, pass_hash, pass_salt, tz) VALUES (?, ?, ?, ?)').bind(username, hash, salt, tz).run();
    const cookie = await startSession(request, env, res.meta.last_row_id);
    return json({ ok: true }, 201, { 'set-cookie': cookie });
  },

  'POST entrar': async ({ request, env }) => {
    const b = await readBody(request);
    const username = String(b.username || '').trim();
    const password = String(b.password || '');
    const recent = await env.DB.prepare(`SELECT COUNT(*) AS n FROM login_failures WHERE username = ? AND at > datetime('now', '-15 minutes')`)
      .bind(username)
      .first();
    if (recent.n >= 10) fail(429, 'Demasiados intentos fallidos. Probá de nuevo en 15 minutos.');
    const u = await env.DB.prepare('SELECT id, pass_hash, pass_salt FROM users WHERE username = ?').bind(username).first();
    const { hash } = await hashPassword(password, u ? u.pass_salt : toB64(new Uint8Array(16)));
    if (!u || !sameString(hash, u.pass_hash)) {
      await env.DB.prepare('INSERT INTO login_failures (username) VALUES (?)').bind(username.slice(0, 40)).run();
      fail(401, 'Usuario o contraseña incorrectos.');
    }
    if (validTz(b.tz)) await env.DB.prepare('UPDATE users SET tz = ? WHERE id = ?').bind(b.tz, u.id).run();
    await env.DB.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`).run();
    await env.DB.prepare(`DELETE FROM login_failures WHERE at <= datetime('now', '-1 day')`).run();
    const cookie = await startSession(request, env, u.id);
    return json({ ok: true }, 200, { 'set-cookie': cookie });
  },

  'POST salir': async ({ request, env }) => {
    const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(request.headers.get('cookie') || '');
    if (m) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(m[1])).run();
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(request, '', 0) });
  },

  'GET yo': async ({ env, user }) => {
    if (!user) return json({ user: null });
    const group = user.group_id ? await env.DB.prepare('SELECT id, name, code FROM groups WHERE id = ?').bind(user.group_id).first() : null;
    return json({ user: { username: user.username }, group });
  },

  'GET hoy': async ({ request, env, user, ctx }) => {
    const t = await ensureToday(request, env, user);
    const counts = await env.DB.prepare(
      `SELECT COUNT(*) AS recibidos,
              SUM(CASE WHEN rating IS NULL AND skipped = 0 AND day < ?2 THEN 1 ELSE 0 END) AS pendientes
       FROM assignments WHERE user_id = ?1`
    )
      .bind(user.id, t.day)
      .first();
    const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM albums').first()).n;
    const base = { day: t.day, recibidos: counts.recibidos, pendientes: counts.pendientes || 0, total, group: t.group && { name: t.group.name } };
    if (t.finished) return json({ ...base, finished: true });
    await completar(env, t.album);
    ctx.waitUntil(calentar(env));
    const assignment = assignmentOut(t.assignment);
    return json({
      ...base,
      album: albumOut(t.album),
      assignment,
      grupo: t.group ? await groupRatings(env, user, t.album.id, assignment.done) : null,
    });
  },

  'POST puntuar': async ({ request, env, user }) => {
    const b = await readBody(request);
    const id = Number(b.assignmentId);
    const skipped = b.skipped === true;
    let halves = null;
    if (!skipped) {
      halves = Number(b.rating) * 2;
      if (!Number.isInteger(halves) || halves < 1 || halves > 10) fail(400, 'El puntaje va de 0,5 a 5 estrellas, de a media estrella.');
    }
    const review = skipped ? null : String(b.review || '').trim().slice(0, 2000) || null;
    const res = await env.DB.prepare(
      `UPDATE assignments SET rating = ?, review = ?, skipped = ?, rated_at = datetime('now') WHERE id = ? AND user_id = ?`
    )
      .bind(halves, review, skipped ? 1 : 0, id, user.id)
      .run();
    if (!res.meta.changes) fail(404, 'No encontramos ese álbum en tu historial.');
    return json({ ok: true });
  },

  'GET historial': async ({ env, user }) => {
    const { results } = await env.DB.prepare(
      `SELECT a.id AS aid, a.day, a.rating, a.review, a.skipped, al.*,
              (SELECT AVG(rating) FROM assignments x WHERE x.album_id = al.id) AS avg
       FROM assignments a JOIN albums al ON al.id = a.album_id
       WHERE a.user_id = ? ORDER BY a.day DESC, a.id DESC`
    )
      .bind(user.id)
      .all();
    return json({
      items: results.map((r) => ({
        album: albumOut(r),
        assignment: assignmentOut({ id: r.aid, day: r.day, rating: r.rating, review: r.review, skipped: r.skipped }),
        promedio: stars(r.avg),
      })),
    });
  },

  'GET albumes': async ({ env }) => {
    const { results } = await env.DB.prepare(
      `SELECT al.*, s.avg, s.n FROM albums al
       LEFT JOIN (SELECT album_id, AVG(rating) AS avg, COUNT(rating) AS n FROM assignments GROUP BY album_id) s ON s.album_id = al.id
       ORDER BY al.region, al.country, al.year`
    ).all();
    return json({ items: results.map((r) => ({ ...albumOut(r), promedio: stars(r.avg), votos: r.n || 0 })) });
  },

  'GET album': async ({ env, user, url, ctx }) => {
    const id = Number(url.searchParams.get('id'));
    const album = await env.DB.prepare('SELECT * FROM albums WHERE id = ?').bind(id).first();
    if (!album) fail(404, 'Ese álbum no está en el catálogo.');
    await completar(env, album);
    ctx.waitUntil(calentar(env));
    const s = await env.DB.prepare('SELECT AVG(rating) AS avg, COUNT(rating) AS n FROM assignments WHERE album_id = ?').bind(id).first();
    const { results } = await env.DB.prepare(
      `SELECT u.username, a.rating, a.review, a.rated_at FROM assignments a JOIN users u ON u.id = a.user_id
       WHERE a.album_id = ? AND a.review IS NOT NULL ORDER BY a.rated_at DESC LIMIT 50`
    )
      .bind(id)
      .all();
    const mine = user ? await env.DB.prepare('SELECT * FROM assignments WHERE user_id = ? AND album_id = ?').bind(user.id, id).first() : null;
    return json({
      album: albumOut(album),
      promedio: stars(s.avg),
      votos: s.n,
      assignment: assignmentOut(mine),
      resenas: results.map((r) => ({ username: r.username, rating: stars(r.rating), review: r.review, fecha: (r.rated_at || '').slice(0, 10) })),
    });
  },

  'POST grupo/crear': async ({ request, env, user }) => {
    if (user.group_id) fail(409, 'Ya estás en un grupo. Salí de ese grupo para crear otro.');
    const name = String((await readBody(request)).name || '').trim();
    if (name.length < 2 || name.length > 40) fail(400, 'El nombre del grupo debe tener entre 2 y 40 caracteres.');
    const code = randomCode();
    const res = await env.DB.prepare('INSERT INTO groups (name, code, owner_id, tz) VALUES (?, ?, ?, ?)').bind(name, code, user.id, user.tz).run();
    const groupId = res.meta.last_row_id;
    await env.DB.prepare('UPDATE users SET group_id = ? WHERE id = ?').bind(groupId, user.id).run();
    // Si quien crea el grupo ya recibió su disco de hoy, ese pasa a ser el disco del grupo.
    const day = localDay(user.tz, request, env);
    const hoy = await env.DB.prepare('SELECT album_id FROM assignments WHERE user_id = ? AND day = ? ORDER BY id DESC LIMIT 1').bind(user.id, day).first();
    if (hoy) await env.DB.prepare('INSERT OR IGNORE INTO group_days (group_id, day, album_id) VALUES (?, ?, ?)').bind(groupId, day, hoy.album_id).run();
    return json({ ok: true, code }, 201);
  },

  'POST grupo/unirse': async ({ request, env, user }) => {
    if (user.group_id) fail(409, 'Ya estás en un grupo. Salí de ese grupo para unirte a otro.');
    const code = String((await readBody(request)).code || '').trim().toUpperCase();
    const g = await env.DB.prepare('SELECT id, name FROM groups WHERE code = ?').bind(code).first();
    if (!g) fail(404, 'No hay ningún grupo con ese código.');
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE group_id = ?').bind(g.id).first()).n;
    if (n >= MAX_GROUP_MEMBERS) fail(409, `El grupo ya tiene ${MAX_GROUP_MEMBERS} integrantes.`);
    await env.DB.prepare('UPDATE users SET group_id = ? WHERE id = ?').bind(g.id, user.id).run();
    return json({ ok: true, name: g.name });
  },

  'POST grupo/salir': async ({ env, user }) => {
    await env.DB.prepare('UPDATE users SET group_id = NULL WHERE id = ?').bind(user.id).run();
    return json({ ok: true });
  },

  'GET grupo': async ({ request, env, user }) => {
    if (!user.group_id) return json({ group: null });
    await ensureToday(request, env, user);
    const DB = env.DB;
    const group = await DB.prepare('SELECT id, name, code FROM groups WHERE id = ?').bind(user.group_id).first();
    const members = (await DB.prepare('SELECT id, username FROM users WHERE group_id = ? ORDER BY username').bind(group.id).all()).results;
    const days = (
      await DB.prepare(
        `SELECT gd.day, al.* FROM group_days gd JOIN albums al ON al.id = gd.album_id WHERE gd.group_id = ? ORDER BY gd.day DESC LIMIT 90`
      )
        .bind(group.id)
        .all()
    ).results;
    const ratings = (
      await DB.prepare(
        `SELECT a.user_id, a.album_id, a.rating, a.skipped FROM assignments a
         WHERE a.user_id IN (SELECT id FROM users WHERE group_id = ?1)
           AND a.album_id IN (SELECT album_id FROM group_days WHERE group_id = ?1)`
      )
        .bind(group.id)
        .all()
    ).results;
    const byAlbum = new Map();
    for (const r of ratings) {
      if (!byAlbum.has(r.album_id)) byAlbum.set(r.album_id, new Map());
      byAlbum.get(r.album_id).set(r.user_id, r);
    }
    return json({
      group: { name: group.name, code: group.code },
      members: members.map((m) => m.username),
      days: days.map((d) => {
        const rs = byAlbum.get(d.id) || new Map();
        const mine = rs.get(user.id);
        const viewerDone = !!mine && (mine.rating != null || !!mine.skipped);
        const given = [...rs.values()].filter((r) => r.rating != null);
        return {
          day: d.day,
          album: albumOut(d),
          visible: viewerDone,
          promedio: viewerDone && given.length ? stars(given.reduce((s, r) => s + r.rating, 0) / given.length) : null,
          ratings: members.map((m) => {
            const r = rs.get(m.id);
            const done = !!r && (r.rating != null || !!r.skipped);
            const show = viewerDone || m.id === user.id;
            return { done, skipped: done && show ? !!r.skipped : null, rating: show && r ? stars(r.rating) : null };
          }),
        };
      }),
    });
  },
};

const PUBLIC = new Set(['GET diag', 'GET resumen', 'POST registro', 'POST entrar', 'POST salir', 'GET yo', 'GET albumes', 'GET album']);

export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const path = [].concat(params.path || []).join('/');
  const key = `${request.method} ${path}`;
  try {
    const handler = routes[key];
    if (!handler) fail(404, 'Ruta desconocida.');
    if (request.method !== 'GET') {
      const origin = request.headers.get('origin');
      if (origin && new URL(origin).host !== url.host) fail(403, 'Origen no permitido.');
    }
    if (!env.DB) fail(500, 'Falta conectar la base de datos (binding DB).');
    await prepararBase(env);
    const user = await currentUser(request, env);
    if (!user && !PUBLIC.has(key)) fail(401, 'Iniciá sesión para continuar.');
    return await handler({ request, env, user, url, ctx: context });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Algo falló en el servidor. Probá de nuevo en un momento.' }, 500);
  }
}
