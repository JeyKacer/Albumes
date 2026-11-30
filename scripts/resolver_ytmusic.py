#!/usr/bin/env python3
"""Busca cada disco del catálogo en YouTube Music y guarda su enlace directo y su tapa.

Lee   data/albums.txt
Escribe data/enlaces.json            (clave "Artista|Título" → enlace, tapa y qué se encontró)
        data/enlaces-pendientes.txt  (los que no se pudieron resolver, para revisar a mano)

Solo consulta los discos que todavía no están en enlaces.json; con --reintentar vuelve a
probar los que quedaron sin resolver. Usa ytmusicapi (librería no oficial, sin cuenta ni clave).

Para fijar un disco a mano, editá su entrada en enlaces.json y agregale "manual": true.
"""
import difflib
import json
import os
import re
import sys
import time
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CATALOGO = RAIZ / "data" / "albums.txt"
ENLACES = RAIZ / "data" / "enlaces.json"
PENDIENTES = RAIZ / "data" / "enlaces-pendientes.txt"
EXTRA = RAIZ / "data" / "busquedas-extra.json"  # búsquedas alternativas (otros títulos o escrituras)
VARIOS = "Varios artistas"
VERSION = 4  # al mejorar el emparejador se sube, y los discos sin resolver se vuelven a buscar


def norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return " ".join("".join(c if c.isalnum() else " " for c in s).split())


def sin_parentesis(s):
    return re.sub(r"\s*[(\[].*?[)\]]\s*", " ", s or "")


def otra_escritura(s):
    return any(c.isalpha() and "LATIN" not in unicodedata.name(c, "") for c in s or "")


def artista_principal(a):
    return re.split(r" & | y | et le | and |, ", a, flags=re.I)[0]


OTRA_EDICION = re.compile(r"\d|\b(vol|volume|pt|part|live|vivo|remix|ii|iii)\b")


def puntuar(album, r):
    """Devuelve un puntaje (0 = no corresponde) para un resultado de búsqueda de álbumes."""
    tipo = r.get("type") or "Album"
    if r.get("resultType") != "album" or tipo not in ("Album", "Álbum", "EP"):
        return 0
    varios = album["artist"] == VARIOS
    artista = norm(artista_principal(album["artist"]))
    titulo = norm(sin_parentesis(album["title"]))
    titulo_completo = norm(album["title"])
    nombre = r.get("title") or ""
    rt, rt_completo = norm(sin_parentesis(nombre)), norm(nombre)
    artistas = [norm(a.get("name")) for a in r.get("artists") or []]
    artista_ok = varios or any(a and (artista in a or (len(a) >= 3 and a in artista)) for a in artistas)
    try:
        anio = int(r.get("year") or 0)
    except ValueError:
        anio = 0

    puntos = 0
    if artista_ok:
        if rt_completo == titulo_completo or rt == titulo_completo:
            puntos = 100
        elif titulo != titulo_completo and titulo_completo in rt_completo:
            puntos = 90
        elif rt and rt == titulo:
            puntos = 100 if titulo == titulo_completo else 80
        elif rt and titulo and rt.startswith(titulo + " ") and not OTRA_EDICION.search(rt[len(titulo):]):
            puntos = 70
        elif len(rt) >= 6 and len(rt) >= 0.5 * len(titulo) and titulo.startswith(rt + " "):
            puntos = 70
        elif len(titulo) >= 8 and difflib.SequenceMatcher(None, rt, titulo).ratio() >= 0.88:
            puntos = 65  # casi igual: abreviaturas, grafías distintas
        elif not varios and anio == album["year"] and otra_escritura(nombre):
            puntos = 50  # mismo artista y año, título en su escritura original
    elif rt and rt == titulo and anio == album["year"] and len(titulo) >= 8:
        puntos = 40  # mismo título y año; el artista figura con otro nombre o en otra escritura
    if not puntos:
        return 0
    if anio == album["year"]:
        puntos += 10
    if tipo == "EP":
        puntos -= 5
    return puntos


def elegir(album, resultados):
    mejor, mejor_puntos = None, 0
    for r in resultados or []:
        p = puntuar(album, r)
        if p > mejor_puntos:
            mejor, mejor_puntos = r, p
    return mejor, mejor_puntos


def leer_catalogo():
    albums = []
    for linea in CATALOGO.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#"):
            continue
        artist, title, year, code, genre = [p.strip() for p in linea.split(" | ")]
        albums.append({"artist": artist, "title": title, "year": int(year)})
    return albums


def tapa(r):
    miniaturas = r.get("thumbnails") or []
    if not miniaturas:
        return None
    url = miniaturas[-1]["url"]
    # Las miniaturas terminan en "=w120-h120-..."; se pide una versión más grande.
    return re.sub(r"=w\d+-h\d+", "=w600-h600", url)


def main():
    reintentar = "--reintentar" in sys.argv
    albums = leer_catalogo()
    enlaces = json.loads(ENLACES.read_text(encoding="utf-8")) if ENLACES.exists() else {}
    extra = json.loads(EXTRA.read_text(encoding="utf-8")) if EXTRA.exists() else {}

    por_resolver = []
    for a in albums:
        actual = enlaces.get(f'{a["artist"]}|{a["title"]}')
        sin_resolver = actual is not None and not actual.get("ytmusic") and not actual.get("manual")
        if actual is None or (sin_resolver and (reintentar or actual.get("version") != VERSION)):
            por_resolver.append(a)
    print(f"{len(albums)} discos en el catálogo, {len(por_resolver)} por resolver")

    if por_resolver:
        from ytmusicapi import YTMusic

        # Se busca como si fuera desde Uruguay: la disponibilidad de los discos cambia según el país.
        yt = YTMusic(location=os.environ.get("YT_PAIS", "UY"))
        errores_seguidos = 0
        for i, a in enumerate(por_resolver, 1):
            clave = f'{a["artist"]}|{a["title"]}'
            varios = a["artist"] == VARIOS
            consultas = [a["title"]] if varios else [f'{a["artist"]} {a["title"]}', a["title"]]
            consultas = extra.get(clave, []) + consultas
            hallado, puntos, fallo, vistos = None, 0, False, []
            for q in consultas:
                try:
                    resultados = yt.search(q, filter="albums", limit=10)
                    errores_seguidos = 0
                except Exception as e:  # red, bloqueo o cambio en YouTube Music
                    print(f"  ! {clave}: {type(e).__name__}: {str(e)[:120]}")
                    fallo = True
                    errores_seguidos += 1
                    break
                hallado, puntos = elegir(a, resultados)
                vistos += [x for x in resultados or [] if x.get("resultType") == "album"][:4]
                time.sleep(0.4)
                if hallado:
                    break
            if errores_seguidos >= 8:
                print("Demasiados errores seguidos: se corta acá y se guarda lo resuelto.")
                break
            if fallo:
                continue  # no se guarda nada: se reintenta en la próxima corrida
            if hallado:
                lista = hallado.get("playlistId")
                url = (
                    f"https://music.youtube.com/playlist?list={lista}"
                    if lista
                    else f'https://music.youtube.com/browse/{hallado["browseId"]}'
                )
                artistas = ", ".join(x.get("name", "") for x in hallado.get("artists") or [])
                enlaces[clave] = {
                    "ytmusic": url,
                    "cover": tapa(hallado),
                    "encontrado": f'{artistas} — {hallado.get("title")} ({hallado.get("year")})',
                    "puntos": puntos,
                }
            else:
                # Se anotan los primeros resultados para poder elegir uno a mano.
                candidatos, ya = [], set()
                for x in vistos:
                    if x.get("browseId") in ya or len(candidatos) >= 10:
                        continue
                    ya.add(x.get("browseId"))
                    nombres = ", ".join(n.get("name", "") for n in x.get("artists") or [])
                    destino = (
                        f'https://music.youtube.com/playlist?list={x["playlistId"]}'
                        if x.get("playlistId")
                        else f'https://music.youtube.com/browse/{x.get("browseId")}'
                    )
                    candidatos.append({"disco": f'{nombres} — {x.get("title")} ({x.get("year")}, {x.get("type")})', "ytmusic": destino, "cover": tapa(x)})
                enlaces[clave] = {"ytmusic": None, "cover": None, "version": VERSION, "candidatos": candidatos}
            if i % 25 == 0:
                print(f"  {i}/{len(por_resolver)}")

    # Solo quedan las entradas de discos que siguen en el catálogo, ordenadas.
    vigentes = {f'{a["artist"]}|{a["title"]}' for a in albums}
    enlaces = {k: enlaces[k] for k in sorted(enlaces) if k in vigentes}
    ENLACES.write_text(json.dumps(enlaces, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    sin = [k for k in sorted(vigentes) if not (enlaces.get(k) or {}).get("ytmusic")]
    dudosos = [k for k, v in enlaces.items() if v.get("ytmusic") and v.get("puntos", 100) < 90 and not v.get("manual")]
    lineas = ["# Discos sin enlace directo a YouTube Music (siguen con el botón de búsqueda)"]
    for k in sin:
        lineas.append(k.replace("|", " — "))
        for c in (enlaces.get(k) or {}).get("candidatos") or []:
            lineas.append(f'    ¿{c["disco"]}?  {c["ytmusic"]}')
    lineas += ["", "# Coincidencias dudosas (conviene revisarlas)"]
    lineas += [f'{k.replace("|", " — ")}  →  {enlaces[k]["encontrado"]}' for k in dudosos]
    PENDIENTES.write_text("\n".join(lineas) + "\n", encoding="utf-8")
    print(f"Con enlace: {len(vigentes) - len(sin)} de {len(vigentes)}. Sin enlace: {len(sin)}. Dudosos: {len(dudosos)}.")


if __name__ == "__main__":
    main()
