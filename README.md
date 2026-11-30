# Atlas de Discos

Un disco por día, de todo el mundo. Cada persona recibe un álbum al azar por día, lo puntúa de 0,5 a 5 estrellas (de a media estrella) y puede compararlo con su grupo.

- **Hosting:** Cloudflare Pages (carpeta `public/`) + Pages Functions (`functions/api/`) + base D1.
- **Sin paso de build:** HTML, CSS y JS a mano.
- **Catálogo:** `data/albums.txt`, una línea por disco.

## Probarlo en tu máquina

```bash
npm install
npm run dev          # http://localhost:8788 (la base local se crea sola)
```

## Publicarlo

El sitio está pensado para Cloudflare Pages conectado a este repo: cada push a `main` se publica solo.

- Sin comando de build; directorio de salida `public`.
- La base D1 y su binding (`DB`) salen de `wrangler.toml`.
- No hay que cargar nada a mano: al arrancar, el sitio crea las tablas y carga el catálogo (ver `datos/instalacion.js`).

Opcional: en el proyecto de Pages, agregá la variable `CONTACTO` (un mail o URL). Se manda a MusicBrainz en el `User-Agent`, como piden sus reglas de uso.

## Sumar o corregir discos

Editá `data/albums.txt` (formato: `Artista | Título | Año | Código de país | Género`) y corré:

```bash
npm run seed     # regenera datos/instalacion.js y seed.sql
git commit -am "Actualizar catálogo" && git push
```

Al publicarse, el sitio detecta el cambio y actualiza la base; nadie pierde sus puntajes. Para sacar un disco, borrá su línea: deja de sortearse y de aparecer en el catálogo, pero sigue en el historial de quien ya lo recibió (los retirados hasta ahora están en `data/retirados.txt`). Si usás un país nuevo, agregalo en `scripts/paises.mjs`. Ojo: si cambiás el artista o el título de un disco, cuenta como disco nuevo.

Para revisar los años contra MusicBrainz (tarda unos 9 minutos, una consulta por segundo):

```bash
npm run verificar
```

## Cómo funciona

- **Disco del día:** se sortea entre los que todavía no te tocaron. No sale dos días seguidos un disco de la misma región (ni, por lo tanto, del mismo país), salvo que ya no quede otro. El día cambia a la medianoche de tu zona horaria. Los discos que no puntuaste quedan en el historial y se pueden puntuar después.
- **Grupos:** cada persona puede estar en un grupo a la vez. Todo el grupo recibe el mismo disco; el día cambia según la zona horaria de quien creó el grupo. Los puntajes de los demás se ven recién cuando ponés el tuyo.
- **Cuentas:** usuario y contraseña. Las contraseñas se guardan con PBKDF2-SHA256 (100.000 iteraciones) y sal por usuario; la sesión es una cookie `HttpOnly`. Tras 10 intentos fallidos, el usuario queda bloqueado 15 minutos.
- **Enlaces y tapas:** están precalculados en `data/enlaces.json` (enlace directo al álbum en YouTube Music y tapa). Los genera la GitHub Action "Enlaces y tapas" con `scripts/resolver_ytmusic.py`, que usa `ytmusicapi` (librería no oficial). Corre sola cuando cambia `data/albums.txt`. Los discos que no encuentra quedan listados en `data/enlaces-pendientes.txt` y siguen con el botón de búsqueda; para fijar uno a mano, editá su entrada en `enlaces.json` y agregale `"manual": true`.
- **Escuchar:** botón directo a YouTube Music cuando hay enlace; Spotify abre la búsqueda en la pestaña de álbumes.

## Lo que todavía no tiene

- Recuperación de contraseña (no se pide email).
- Límite de registros por IP o captcha. Antes de difundir el sitio conviene activar Turnstile o una regla de rate limiting en Cloudflare.
- Moderación de reseñas, perfiles públicos y pausa de fines de semana.
