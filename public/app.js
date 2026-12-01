// Atlas de Discos — interfaz (sin dependencias ni paso de build)

const vista = document.getElementById('vista');
const nav = document.getElementById('nav');

const REGIONES = {
  'América Latina y Caribe': ['#d1354f', '#fff'],
  'Europa': ['#2e5fb8', '#fff'],
  'África': ['#e39a12', '#161a33'],
  'Asia': ['#198f7b', '#fff'],
  'Medio Oriente y Cáucaso': ['#8a4fb0', '#fff'],
  'Mundo anglo': ['#5b6475', '#fff'],
  'Oceanía': ['#2fa3cf', '#161a33'],
};

// ───────── utilidades
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => (n == null ? '' : (Math.round(n * 10) / 10).toLocaleString('es', { maximumFractionDigits: 1 }));
const fecha = (dia) => new Date(dia + 'T12:00:00').toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
const colorRegion = (region) => {
  const [fondo, tinta] = REGIONES[region] || ['#161a33', '#fff'];
  return `style="--region:${fondo};--obi-tinta:${tinta}"`;
};
const guardado = {
  leer: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  poner: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};

async function api(ruta, cuerpo) {
  let r;
  try {
    r = await fetch('/api/' + ruta, cuerpo === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch {
    throw new Error('No hay conexión con el servidor. Revisá tu internet y probá de nuevo.');
  }
  let datos = {};
  try { datos = await r.json(); } catch { /* respuesta sin JSON */ }
  if (!r.ok) throw Object.assign(new Error(datos.error || 'Algo falló. Probá de nuevo en un momento.'), { status: r.status });
  return datos;
}

let avisoTimer;
function aviso(texto) {
  const el = document.getElementById('aviso');
  el.textContent = texto;
  el.classList.add('visible');
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => el.classList.remove('visible'), 2600);
}

// ───────── piezas
const estrellas = (v, clase = 'mini') =>
  `<span class="estrellas ${clase}" style="--v:${v}" role="img" aria-label="${num(v)} de 5 estrellas"><span class="relleno"></span></span>`;

const funda = (a) => `
  <div class="funda" ${colorRegion(a.region)}>
    <div class="obi"><span>${esc(a.country)}</span><span>${a.year}</span></div>
    <div class="tapa"><strong>${esc(a.title)}</strong><em>${esc(a.artist)}</em>
      ${a.cover ? `<img src="${esc(a.cover)}" alt="Tapa de ${esc(a.title)}">` : ''}</div>
  </div>`;

function escuchar(a) {
  const q = encodeURIComponent((a.artist === 'Varios artistas' ? '' : a.artist + ' ') + a.title);
  const destinos = [
    a.links?.ytmusic
      ? ['Abrir en YouTube Music', a.links.ytmusic, 'boton']
      : ['Buscar en YouTube Music', `https://music.youtube.com/search?q=${q}`, 'boton claro'],
    ['Buscar en Spotify', `https://open.spotify.com/search/${q}/albums`, 'boton claro'],
  ];
  return `<div class="escuchar">${destinos.map(([n, u, c]) => `<a class="${c}" href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join('')}</div>`;
}

function selector(valor) {
  const zonas = Array.from({ length: 10 }, (_, i) => {
    const v = (i + 1) / 2;
    const activo = valor === v;
    return `<button type="button" role="radio" aria-checked="${activo}" tabindex="${activo || (!valor && i === 0) ? 0 : -1}" aria-label="${num(v)} ${v === 1 ? 'estrella' : 'estrellas'}" data-v="${v}"></button>`;
  }).join('');
  return `<div class="puntaje">
    <div class="estrellas" id="selector" style="--v:${valor || 0}"><span class="relleno"></span><div class="zonas" role="radiogroup" aria-label="Tu puntaje">${zonas}</div></div>
    <output id="selector-num">${valor ? num(valor) : ''}</output>
  </div>`;
}

function formPuntaje(as) {
  return `<form id="form-puntaje" novalidate>
    <h2 class="subtitulo">Tu puntaje</h2>
    ${as.skipped ? '<p class="dato">Lo marcaste como no escuchado. Podés puntuarlo cuando quieras.</p>' : ''}
    ${selector(as.rating)}
    <label for="resena">Reseña (opcional)</label>
    <textarea id="resena" maxlength="2000">${esc(as.review)}</textarea>
    <p class="error" id="form-error" hidden></p>
    <div class="acciones">
      <button class="boton" type="submit">${as.rating ? 'Guardar cambios' : 'Guardar puntaje'}</button>
      ${as.done ? '' : '<button class="boton claro" type="button" id="saltear">No lo escuché</button>'}
    </div>
  </form>`;
}

function activarPuntaje(as, alGuardar) {
  const form = document.getElementById('form-puntaje');
  if (!form) return;
  const sel = document.getElementById('selector');
  const numEl = document.getElementById('selector-num');
  const botones = [...sel.querySelectorAll('button')];
  const error = document.getElementById('form-error');
  let valor = as.rating || 0;

  const pintar = (v) => { sel.style.setProperty('--v', v); numEl.textContent = v ? num(v) : ''; };
  const elegir = (v, enfocar) => {
    valor = Math.min(5, Math.max(0.5, v));
    botones.forEach((b) => {
      const activo = Number(b.dataset.v) === valor;
      b.setAttribute('aria-checked', activo);
      b.tabIndex = activo ? 0 : -1;
      if (activo && enfocar) b.focus();
    });
    pintar(valor);
    error.hidden = true;
  };
  botones.forEach((b) => {
    b.addEventListener('click', () => elegir(Number(b.dataset.v)));
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && pintar(Number(b.dataset.v)));
  });
  sel.addEventListener('pointerleave', () => pintar(valor));
  sel.addEventListener('keydown', (e) => {
    const paso = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 }[e.key];
    if (!paso) return;
    e.preventDefault();
    elegir((valor || 0) + paso, true);
  });

  const enviar = async (cuerpo, mensaje) => {
    form.querySelectorAll('button').forEach((b) => (b.disabled = true));
    try {
      await api('puntuar', { assignmentId: as.id, ...cuerpo });
      aviso(mensaje);
      alGuardar();
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      form.querySelectorAll('button').forEach((b) => (b.disabled = false));
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!valor) {
      error.textContent = 'Elegí un puntaje tocando las estrellas.';
      error.hidden = false;
      return;
    }
    enviar({ rating: valor, review: document.getElementById('resena').value }, 'Puntaje guardado');
  });
  document.getElementById('saltear')?.addEventListener('click', () => enviar({ skipped: true }, 'Marcado como no escuchado'));
}

function estadoIntegrante(r) {
  if (!r.done) return '<span class="dato">Todavía no puntuó</span>';
  if (r.skipped) return '<span class="dato">No lo escuchó</span>';
  if (r.rating == null) return '<span class="dato">Ya puntuó</span>';
  return `<span>${estrellas(r.rating)} <b>${num(r.rating)}</b></span>`;
}

const integrantes = (lista, clase = '') =>
  `<ul class="integrantes ${clase}">${lista
    .map((r) => `<li><div class="fila"><span>${esc(r.username)}</span>${estadoIntegrante(r)}</div>${r.review ? `<p class="opinion">${esc(r.review)}</p>` : ''}</li>`)
    .join('')}</ul>`;

function ficha(d, encabezado = '') {
  const a = d.album;
  return `<article class="ficha">
    ${funda(a)}
    <div>
      ${encabezado}
      <h1 class="titulo">${esc(a.title)}</h1>
      <p class="artista">${esc(a.artist)}</p>
      <p class="dato">${esc(a.country)}, ${a.year}. ${esc(a.genre)}.</p>
      ${d.votos ? `<p class="dato">${estrellas(d.promedio)} ${num(d.promedio)} de promedio entre ${d.votos} ${d.votos === 1 ? 'puntaje' : 'puntajes'}.</p>` : ''}
      ${escuchar(a)}
      ${d.assignment ? formPuntaje(d.assignment) : ''}
      ${d.grupo ? `<h2 class="subtitulo">${esc(d.group.name)}</h2>
        ${d.assignment.done ? '' : '<p class="dato chico">Vas a ver los puntajes y opiniones del grupo cuando pongas el tuyo.</p>'}
        ${integrantes(d.grupo)}` : ''}
    </div>
  </article>`;
}

const filaDisco = (a, lado, sub) => `<li ${colorRegion(a.region)}>
  <span class="lomo"></span>
  <a href="#/album/${a.id}"><strong>${esc(a.title)}</strong><span class="dato">${esc(a.artist)}${sub ? `, ${esc(sub)}` : ''}</span></a>
  <span class="lado">${lado}</span>
</li>`;

function franja(conteos) {
  const orden = Object.keys(REGIONES).filter((r) => conteos[r]);
  return `<div class="franja" aria-hidden="true">${orden.map((r) => `<i style="--region:${REGIONES[r][0]};flex:${conteos[r]}"></i>`).join('')}</div>
  <ul class="leyenda">${orden.map((r) => `<li ${colorRegion(r)}><span><b>${conteos[r]}</b> ${esc(r)}</span></li>`).join('')}</ul>`;
}

// ───────── sesión
let yo = null;
let grupo = null;

async function cargarSesion() {
  const d = await api('yo');
  yo = d.user;
  grupo = d.group;
  nav.hidden = !yo;
  document.getElementById('pie').hidden = !yo;
  document.getElementById('quien').textContent = yo ? `Entraste como ${yo.username}.` : '';
}

async function unirsePendiente() {
  const codigo = guardado.leer('codigo');
  if (!codigo || !yo) return false;
  guardado.poner('codigo', null);
  try {
    const r = await api('grupo/unirse', { code: codigo });
    aviso(`Te uniste a ${r.name}`);
  } catch (e) {
    aviso(e.message);
  }
  await cargarSesion();
  location.hash = '#/grupo';
  return true;
}

document.getElementById('salir').addEventListener('click', async () => {
  await api('salir', {});
  await cargarSesion();
  location.hash = '#/';
  navegar();
});

// ───────── vistas
async function verPortada() {
  const r = await api('resumen');
  const conteos = Object.fromEntries(r.regiones.map((x) => [x.region, x.n]));
  const invitado = guardado.leer('codigo');
  vista.innerHTML = `<div class="columna" style="--ancho:46rem">
    <h1 class="titular">Un disco por día, de todo el mundo.</h1>
    <p style="margin-top:1.25rem;font-size:1.15rem;max-width:36rem">Cada día te toca un álbum al azar entre ${r.total} discos de ${r.paises} países. Lo escuchás, le ponés de media a cinco estrellas y lo comparás con tu grupo.</p>
    ${franja(conteos)}
    <p style="margin-top:1rem"><a href="#/catalogo">Ver el catálogo completo</a></p>
    ${invitado ? '<p style="margin-top:2rem;font-weight:700">Te invitaron a un grupo. Creá tu cuenta o entrá para unirte.</p>' : ''}
    <div class="pestanas" role="tablist">
      <button type="button" role="tab" id="tab-crear" aria-selected="true">Crear cuenta</button>
      <button type="button" role="tab" id="tab-entrar" aria-selected="false">Entrar</button>
    </div>
    <form id="form-cuenta" style="max-width:22rem" novalidate>
      <label for="usuario">Usuario</label>
      <input type="text" id="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="20" required>
      <label for="clave">Contraseña</label>
      <input type="password" id="clave" autocomplete="new-password" required>
      <p class="ayuda" id="ayuda-clave">Mínimo 8 caracteres. No pedimos email, así que guardala bien: no hay forma de recuperarla.</p>
      <p class="error" id="cuenta-error" hidden></p>
      <div class="acciones"><button class="boton" type="submit" id="cuenta-boton">Crear cuenta</button></div>
    </form>
  </div>`;

  let modo = 'registro';
  const tabs = { registro: document.getElementById('tab-crear'), entrar: document.getElementById('tab-entrar') };
  const cambiar = (m) => {
    modo = m;
    tabs.registro.setAttribute('aria-selected', m === 'registro');
    tabs.entrar.setAttribute('aria-selected', m === 'entrar');
    document.getElementById('cuenta-boton').textContent = m === 'registro' ? 'Crear cuenta' : 'Entrar';
    document.getElementById('ayuda-clave').hidden = m !== 'registro';
    document.getElementById('clave').autocomplete = m === 'registro' ? 'new-password' : 'current-password';
    document.getElementById('cuenta-error').hidden = true;
  };
  tabs.registro.addEventListener('click', () => cambiar('registro'));
  tabs.entrar.addEventListener('click', () => cambiar('entrar'));

  document.getElementById('form-cuenta').addEventListener('submit', async (e) => {
    e.preventDefault();
    const error = document.getElementById('cuenta-error');
    const boton = document.getElementById('cuenta-boton');
    boton.disabled = true;
    try {
      await api(modo, {
        username: document.getElementById('usuario').value,
        password: document.getElementById('clave').value,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      await cargarSesion();
      if (!(await unirsePendiente())) navegar();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      boton.disabled = false;
    }
  });
}

async function verHoy() {
  const d = await api('hoy');
  if (d.finished) {
    vista.innerHTML = `<div class="columna"><h1 class="titulo">Escuchaste los ${d.total} discos del catálogo.</h1>
      <p style="margin-top:1rem">No queda ninguno por sortear. Cuando se sumen discos nuevos, van a aparecer acá.</p>
      <div class="acciones"><a class="boton" href="#/historial">Ver tu historial</a></div></div>`;
    return;
  }
  const encabezado = `<p class="dato" style="margin-bottom:.5rem">Disco ${d.recibidos} de ${d.total}, ${fecha(d.day)}</p>`;
  vista.innerHTML =
    ficha(d, encabezado) +
    (d.pendientes ? `<p style="margin-top:2rem"><a href="#/historial">Tenés ${d.pendientes} ${d.pendientes === 1 ? 'disco anterior' : 'discos anteriores'} sin puntuar</a></p>` : '');
  activarPuntaje(d.assignment, verHoy);
}

async function verAlbum(id) {
  const d = await api('album?id=' + encodeURIComponent(id));
  vista.innerHTML =
    ficha(d) +
    (yo && !d.assignment ? '<p class="dato" style="margin-top:1.5rem">Todavía no te tocó este disco. Vas a poder puntuarlo cuando salga sorteado.</p>' : '') +
    `<section class="columna"><h2 class="subtitulo">Reseñas</h2>
      ${d.resenasOcultas
        ? '<p class="dato">Vas a ver el promedio y las reseñas cuando puntúes este disco.</p>'
        : d.resenas.length
        ? d.resenas.map((r) => `<div class="resena"><b>${esc(r.username)}</b> ${estrellas(r.rating)} ${num(r.rating)}<p>${esc(r.review)}</p></div>`).join('')
        : '<p class="dato">Nadie escribió una reseña de este disco todavía.</p>'}
    </section>`;
  if (d.assignment) activarPuntaje(d.assignment, () => verAlbum(id));
}

async function verHistorial() {
  const { items } = await api('historial');
  if (!items.length) {
    vista.innerHTML = `<div class="columna"><h1 class="titulo">Historial</h1><p style="margin-top:1rem">Tu historial empieza con el disco de hoy.</p>
      <div class="acciones"><a class="boton" href="#/">Ver el disco de hoy</a></div></div>`;
    return;
  }
  const puntuados = items.filter((i) => i.assignment.rating != null);
  const promedio = puntuados.length ? puntuados.reduce((s, i) => s + i.assignment.rating, 0) / puntuados.length : null;
  const conteos = {};
  for (const i of items) conteos[i.album.region] = (conteos[i.album.region] || 0) + 1;
  const estado = (as) =>
    as.rating != null ? `${estrellas(as.rating)} <b>${num(as.rating)}</b>` : as.skipped ? '<span class="dato">No escuchado</span>' : '<b>Sin puntuar</b>';
  vista.innerHTML = `<div class="columna" style="--ancho:44rem">
    <h1 class="titulo">Historial</h1>
    <div class="resumen">
      <p><b>${items.length}</b>${items.length === 1 ? 'disco recibido' : 'discos recibidos'}</p>
      <p><b>${puntuados.length}</b>${puntuados.length === 1 ? 'puntuado' : 'puntuados'}</p>
      <p><b>${promedio == null ? '–' : num(promedio)}</b>tu promedio</p>
      <p><b>${new Set(items.map((i) => i.album.code)).size}</b>países</p>
    </div>
    ${franja(conteos)}
    <ul class="lista" style="margin-top:1.5rem">${items.map((i) => filaDisco(i.album, estado(i.assignment), `${i.album.country}, ${i.album.year}`)).join('')}</ul>
  </div>`;
}

async function verCatalogo() {
  const { items } = await api('albumes');
  const regiones = Object.keys(REGIONES).filter((r) => items.some((a) => a.region === r));
  vista.innerHTML = `<div class="columna" style="--ancho:44rem">
    <h1 class="titulo">Catálogo</h1>
    <p class="dato" style="margin-top:.5rem">${items.length} discos de ${new Set(items.map((a) => a.code)).size} países.</p>
    <label for="filtro">Región</label>
    <select id="filtro"><option value="">Todas las regiones</option>${regiones.map((r) => `<option>${esc(r)}</option>`).join('')}</select>
    <div id="catalogo"></div>
  </div>`;
  const pintar = (region) => {
    const porPais = new Map();
    for (const a of items) {
      if (region && a.region !== region) continue;
      if (!porPais.has(a.country)) porPais.set(a.country, []);
      porPais.get(a.country).push(a);
    }
    document.getElementById('catalogo').innerHTML = [...porPais.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'es'))
      .map(([pais, lista]) => `<h2 class="pais">${esc(pais)}</h2>
        <ul class="lista">${lista.map((a) => filaDisco(a, a.votos ? `${estrellas(a.promedio)} ${num(a.promedio)}` : '', String(a.year))).join('')}</ul>`)
      .join('');
  };
  document.getElementById('filtro').addEventListener('change', (e) => pintar(e.target.value));
  pintar('');
}

async function verGrupo() {
  const d = await api('grupo');
  if (!d.group) {
    vista.innerHTML = `<div class="columna">
      <h1 class="titulo">Escuchá con otras personas</h1>
      <p style="margin-top:1rem">En un grupo, a todos les toca el mismo disco cada día y pueden comparar puntajes.</p>
      <form id="form-crear" novalidate>
        <h2 class="subtitulo">Crear un grupo</h2>
        <label for="nombre-grupo">Nombre del grupo</label>
        <input type="text" id="nombre-grupo" maxlength="40" required>
        <div class="acciones"><button class="boton" type="submit">Crear grupo</button></div>
      </form>
      <form id="form-unirse" novalidate>
        <h2 class="subtitulo">Unirte con un código</h2>
        <label for="codigo-grupo">Código de invitación</label>
        <input type="text" id="codigo-grupo" maxlength="8" autocapitalize="characters" spellcheck="false" required>
        <div class="acciones"><button class="boton" type="submit">Unirme al grupo</button></div>
      </form>
      <p class="error" id="grupo-error" hidden></p>
    </div>`;
    const error = document.getElementById('grupo-error');
    const enviar = (ruta, cuerpo) => async (e) => {
      e.preventDefault();
      try {
        await api(ruta, cuerpo());
        await cargarSesion();
        verGrupo();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    };
    document.getElementById('form-crear').addEventListener('submit', enviar('grupo/crear', () => ({ name: document.getElementById('nombre-grupo').value })));
    document.getElementById('form-unirse').addEventListener('submit', enviar('grupo/unirse', () => ({ code: document.getElementById('codigo-grupo').value })));
    return;
  }

  const enlace = `${location.origin}/#/unirse/${d.group.code}`;
  const conNombres = (dia) => dia.ratings.map((r, i) => ({ username: d.members[i], ...r }));
  const hoy = d.days.find((x) => x.day === d.today) || null;
  const anteriores = d.days.filter((x) => x !== hoy);
  vista.innerHTML = `<div class="columna" style="--ancho:44rem">
    <h1 class="titulo">${esc(d.group.name)}</h1>
    <p class="dato" style="margin-top:.4rem">${d.members.length} ${d.members.length === 1 ? 'integrante' : 'integrantes'}: ${d.members.map(esc).join(', ')}.</p>
    <label for="enlace">Enlace para invitar</label>
    <div class="invitacion"><input type="text" id="enlace" readonly value="${esc(enlace)}"><button type="button" class="boton" id="copiar">Copiar</button></div>
    <p class="ayuda">O pasales el código ${esc(d.group.code)}.</p>
    ${hoy ? `<h2 class="subtitulo">Disco de hoy</h2>
      <article class="ficha compacta">
        ${funda(hoy.album)}
        <div>
          <h3 class="titulo"><a href="#/album/${hoy.album.id}" style="text-decoration:none">${esc(hoy.album.title)}</a></h3>
          <p class="artista">${esc(hoy.album.artist)}</p>
          <p class="dato">${esc(hoy.album.country)}, ${hoy.album.year}. ${esc(hoy.album.genre)}.</p>
          ${escuchar(hoy.album)}
          ${hoy.visible
            ? (hoy.promedio != null ? `<p style="margin-top:1rem">${estrellas(hoy.promedio)} <b>${num(hoy.promedio)}</b> <span class="dato">de promedio en el grupo</span></p>` : '')
            : `<p class="dato chico" style="margin-top:1rem">Vas a ver los puntajes y opiniones del grupo cuando pongas el tuyo.</p>
               <div class="acciones" style="margin-top:.6rem"><a class="boton" href="#/">Puntuar el disco de hoy</a></div>`}
        </div>
      </article>
      ${integrantes(conNombres(hoy))}` : ''}
    ${anteriores.length ? `<h2 class="subtitulo">Días anteriores</h2>` : ''}
    ${anteriores.map((dia) => `<section class="dia" ${colorRegion(dia.album.region)}>
        <header><span class="lomo"></span>
          <a href="#/album/${dia.album.id}" style="text-decoration:none"><strong>${esc(dia.album.title)}</strong><br><span class="dato">${esc(dia.album.artist)}, ${fecha(dia.day)}</span></a>
          <span>${dia.promedio != null ? `${estrellas(dia.promedio)} <b>${num(dia.promedio)}</b>` : ''}</span>
        </header>
        ${dia.visible ? '' : `<p class="dato chico">Puntualo para ver qué le puso el resto.</p>`}
        ${integrantes(conNombres(dia), 'chico')}
      </section>`).join('')}
    <div class="acciones" style="margin-top:2rem"><button type="button" class="boton claro" id="salir-grupo">Salir del grupo</button></div>
  </div>`;
  document.getElementById('copiar').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      aviso('Enlace copiado');
    } catch {
      document.getElementById('enlace').select();
      aviso('Copiá el enlace seleccionado');
    }
  });
  document.getElementById('salir-grupo').addEventListener('click', async (e) => {
    if (e.target.dataset.confirmar !== '1') {
      e.target.dataset.confirmar = '1';
      e.target.textContent = 'Tocá de nuevo para salir del grupo';
      return;
    }
    await api('grupo/salir', {});
    await cargarSesion();
    aviso('Saliste del grupo');
    verGrupo();
  });
}

// ───────── navegación
const sesionLista = cargarSesion().catch(() => {});

async function navegar() {
  await sesionLista;
  const [ruta = '', arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (ruta === 'unirse' && arg) {
    guardado.poner('codigo', arg.toUpperCase().slice(0, 8));
    if (await unirsePendiente()) return;
  }
  const publica = ruta === 'catalogo' || ruta === 'album';
  const actual = !yo && !publica ? 'portada' : ruta === 'unirse' ? 'hoy' : ruta || 'hoy';
  nav.querySelectorAll('a').forEach((a) => (a.dataset.ruta === actual ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  try {
    if (actual === 'portada') await verPortada();
    else if (actual === 'historial') await verHistorial();
    else if (actual === 'grupo') await verGrupo();
    else if (actual === 'catalogo') await verCatalogo();
    else if (actual === 'album' && arg) await verAlbum(arg);
    else await verHoy();
  } catch (e) {
    if (e.status === 401) {
      await cargarSesion();
      await verPortada();
    } else {
      vista.innerHTML = `<div class="columna"><h1 class="titulo">No pudimos cargar esta página</h1><p style="margin-top:1rem">${esc(e.message)}</p>
        <div class="acciones"><button class="boton" type="button" id="reintentar">Reintentar</button></div></div>`;
      document.getElementById('reintentar').addEventListener('click', navegar);
    }
  }
  window.scrollTo(0, 0);
}

// Si la tapa no carga, queda la funda tipográfica.
vista.addEventListener('error', (e) => e.target.matches?.('.tapa img') && e.target.remove(), true);
window.addEventListener('hashchange', navegar);
navegar();
