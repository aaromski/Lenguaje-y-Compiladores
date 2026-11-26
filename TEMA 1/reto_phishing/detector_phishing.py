#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Detector de mensajes de estafa y phishing — piloto del Reto Evaluado.
Asignatura: Lenguajes y Compiladores (Tema 1). Enfoque altruista: proteger a
personas del entorno familiar y vecinal que reciben mensajes sospechosos por
WhatsApp, correo o SMS.

El programa replica sobre lenguaje natural las fases de un analizador léxico de
compilador:

    1. Normalización : plegado de mayúsculas, acentos y espacios (caso base del lexer).
    2. Coincidencia  : términos literales con borde de palabra + expresiones
                       regulares declaradas en el corpus JSON.
    3. Evaluación    : suma ponderada de reglas de fraude y de atenuantes de
                       legitimidad frente a un umbral de sospecha.
    4. Trazabilidad  : registro de qué patrones disparó cada mensaje y con cuánto
                       aporte, para que el resultado sea auditable en el informe.

Salida por consola: en lenguaje natural para quien revisa un mensaje; con
`--tecnico` añade ids de reglas, expresiones regulares y detalle del corpus.
Salida en disco: resultados/resultados_evaluacion.json y resultados/resumen_evaluacion.txt
(siempre con el detalle técnico completo, sea cual sea el modo de consola).

Uso:
    python detector_phishing.py                       # sin banderas: menú en bucle
    python detector_phishing.py --lote                # evalúa la batería y escribe reportes
    python detector_phishing.py --mensaje "Te ganaste un bono, haz clic aquí"
    python detector_phishing.py --archivo mensajes_nuevos.txt
    python detector_phishing.py --interactivo
    python detector_phishing.py --umbral 3
    python detector_phishing.py --tecnico             # consola con detalle técnico

Sin dependencias externas: solo la biblioteca estándar de Python 3.8+.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import traceback
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Iterable, Optional, Pattern

# ---------------------------------------------------------------------------
# Rutas y etiquetas
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
RUTA_PATRONES = BASE_DIR / "patrones.json"
RUTA_CASOS = BASE_DIR / "casos_de_prueba.json"
RUTA_RESULTADOS = BASE_DIR / "resultados"
ARCHIVO_JSON = "resultados_evaluacion.json"
ARCHIVO_TEXTO = "resumen_evaluacion.txt"

FRAUDE = "fraudulento"
LEGITIMO = "legitimo"
# El corpus usa estas dos palabras; se admiten sinónimos frecuentes para que no
# haga falta reescribir a mano un archivo externo.
ALIAS_ESPERADO = {
    "fraudulento": FRAUDE,
    "fraude": FRAUDE,
    "estafa": FRAUDE,
    "phishing": FRAUDE,
    "legitimo": LEGITIMO,
    "legitima": LEGITIMO,
    "normal": LEGITIMO,
}
UMBRAL_POR_DEFECTO = 4
ANCHO_TEXTO = 72

# Con `--tecnico` / `--detalle-tecnico` la consola vuelve a hablar en términos del
# corpus (ids de regla, regex, evidencias). Por defecto se usa la redacción natural.
TECNICO = False

# Las cuatro categorías del corpus traducidas a lo que una persona entiende en un
# mensaje. Si el JSON cambia de categorías, `senal_sencilla` recurre a la propia
# etiqueta, así que el texto no depende de que estos ids sigan existiendo.
SENALES_FRAUDE = {
    "presion_urgencia": "apresura o amenaza con consecuencias graves",
    "solicitud_datos_o_pagos": "pide datos personales, claves o un pago",
    "promesas_irreales": "ofrece un premio, bono o beneficio fácil",
    "enlaces_o_referencias": "incluye enlaces o direcciones extrañas",
}


# ---------------------------------------------------------------------------
# Fase 1 — Normalización del flujo de caracteres
# ---------------------------------------------------------------------------

def plegar_acentos(texto: str) -> str:
    """Pasa a minúsculas y elimina diacríticos: Código → codigo."""
    descompuesto = unicodedata.normalize("NFD", texto.lower())
    return "".join(caracter for caracter in descompuesto if unicodedata.category(caracter) != "Mn")


def plegar_blancos(texto: str) -> str:
    """Deja el texto original intacto, solo colapsa espacios y saltos de línea."""
    return re.sub(r"\s+", " ", texto).strip()


def normalizar(texto: str) -> str:
    """Texto canónico sobre el que se prueban todos los patrones del corpus."""
    return plegar_blancos(plegar_acentos(texto))


def regex_de_termino(termino: str) -> Optional[Pattern[str]]:
    """
    Compila un término literal del corpus como búsqueda con borde de palabra.

    El borde solo se exige en el extremo que empieza o termina con carácter de
    palabra: 'http://' y '.xyz' no lo tienen, y pedírselo impediría encontrarlos
    dentro de una URL real. Sin borde, 'pin' coincidiría dentro de 'pino'.
    """
    plegado = normalizar(termino)
    if not plegado:
        return None
    prefijo = r"(?<!\w)" if re.match(r"\w", plegado) else ""
    sufijo = r"(?!\w)" if re.match(r"\w", plegado[-1]) else ""
    return re.compile(f"{prefijo}{re.escape(plegado)}{sufijo}")


def regex_de_patron(patron: str) -> Pattern[str]:
    """
    Compila una expresión regular del corpus.

    Se le aplica el mismo plegado de acentos que al mensaje porque el JSON escribe
    alternativas acentuadas dentro de la propia regex ('último aviso'). No se
    pliegan los espacios para no alterar cuantificadores como {0,25}.
    """
    return re.compile(plegar_acentos(patron), re.IGNORECASE)


# ---------------------------------------------------------------------------
# Estructura del corpus (reglas de fraude + atenuantes de legitimidad)
# ---------------------------------------------------------------------------

@dataclass
class Patron:
    """Una regla de fraude o un atenuante, ya compilado y listo para evaluar."""

    identificador: str
    clase: str                       # "fraude" | "atenuante"
    etiqueta: str                    # categoría o descripción del JSON
    aporte: int                      # peso positivo o ajuste negativo
    terminos: list = field(default_factory=list)   # [(literal, regex)]
    regex: Optional[Pattern[str]] = None
    texto_regex: str = ""

    @property
    def tipo(self) -> str:
        return "regla" if self.clase == "fraude" else "atenuante"


@dataclass
class Corpus:
    """Juego de patrones junto con el umbral de sospecha que los gobierna."""

    umbral: int
    patrones: list = field(default_factory=list)
    avisos: list = field(default_factory=list)
    origen: str = ""

    @property
    def reglas(self) -> list:
        return [p for p in self.patrones if p.clase == "fraude"]

    @property
    def atenuantes(self) -> list:
        return [p for p in self.patrones if p.clase == "atenuante"]

    @property
    def peso_maximo(self) -> int:
        return sum(p.aporte for p in self.reglas)


@dataclass
class Caso:
    """Mensaje pendiente de evaluar, con su etiqueta de referencia si la tiene."""

    identificador: str
    texto: str
    esperado: Optional[str] = None
    fuente: str = ""


# ---------------------------------------------------------------------------
# Carga de datos
# ---------------------------------------------------------------------------

def leer_json(ruta: Path):
    """Lee UTF-8 tolerando BOM; aborta con un mensaje claro si falla."""
    try:
        with open(ruta, "r", encoding="utf-8-sig") as archivo:
            return json.load(archivo)
    except FileNotFoundError:
        raise SystemExit(f"[error] no existe el archivo: {ruta}")
    except json.JSONDecodeError as error:
        raise SystemExit(f"[error] JSON inválido en {ruta.name}: {error}")


def compilar_bloque(bloque: dict, clase: str, avisos: list) -> Optional[Patron]:
    """Convierte una entrada del JSON en un Patron y anota lo que no cuadre."""
    identificador = str(bloque.get("id", "SIN_ID"))
    terminos = []
    for literal in bloque.get("palabras_o_frases", []) or []:
        compilada = regex_de_termino(str(literal))
        if compilada is None:
            avisos.append(f"{identificador}: término vacío, se ignoró")
            continue
        terminos.append((str(literal), compilada))
    texto_regex = str(bloque.get("regex", "") or "")
    regex = None
    if texto_regex:
        try:
            regex = regex_de_patron(texto_regex)
        except re.error as error:
            avisos.append(f"{identificador}: la regex no compila ({error}), se descartó")
    if clase == "fraude":
        aporte = int(bloque.get("peso", 0))
        etiqueta = str(bloque.get("categoria", "")) or identificador
        if not aporte:
            avisos.append(f"{identificador}: regla sin peso, aportará 0")
    else:
        aporte = int(bloque.get("ajuste_puntaje", 0))
        etiqueta = str(bloque.get("descripcion", "")) or identificador
        if aporte >= 0:
            avisos.append(f"{identificador}: un atenuante debe restar puntos (ajuste {aporte})")
    if not terminos and regex is None:
        avisos.append(f"{identificador}: sin términos ni regex utilizables, nunca coincidirá")
    return Patron(identificador, clase, etiqueta, aporte, terminos, regex, texto_regex)


def cargar_patrones(ruta: Path) -> Corpus:
    """Parsea el JSON de patrones formales y deja el corpus listo para evaluar."""
    datos = leer_json(ruta)
    if not isinstance(datos, dict):
        raise SystemExit(f"[error] {ruta.name} debe ser un objeto JSON con las claves del corpus")
    avisos = []
    if "umbral_sospecha" not in datos:
        avisos.append(f"falta la clave 'umbral_sospecha', se asumió {UMBRAL_POR_DEFECTO}")
    patrones = []
    for clave, clase in (("reglas_fraude", "fraude"), ("atenuantes_legitimidad", "atenuante")):
        for bloque in datos.get(clave, []) or []:
            patron = compilar_bloque(bloque, clase, avisos)
            if patron:
                patrones.append(patron)
    if not [p for p in patrones if p.clase == "fraude"]:
        raise SystemExit("[error] el corpus no define ninguna regla de fraude")
    return Corpus(int(datos.get("umbral_sospecha", UMBRAL_POR_DEFECTO)), patrones, avisos, str(ruta))


def etiquetar(valor) -> Optional[str]:
    """Normaliza la etiqueta de referencia de un caso; None si no es utilizable."""
    if valor is None:
        return None
    return ALIAS_ESPERADO.get(normalizar(str(valor)).strip())


def casos_desde_datos(datos, fuente: str, prefijo: str) -> list:
    """
    Construye la lista de casos a partir de un objeto JSON ya parseado.

    Acepta una lista o un diccionario con clave 'casos'/'mensajes'; cada elemento
    puede ser una cadena o un objeto con texto/esperado. Los identificadores no
    necesitan ser consecutivos ni venir ordenados: se conservan tal cual y solo
    se genera uno (prefijo + índice) cuando el caso no lo trae.
    """
    if isinstance(datos, dict):
        datos = datos.get("casos", datos.get("mensajes", []))
    casos = []
    for indice, entrada in enumerate(datos, start=1):
        if isinstance(entrada, str):
            texto = plegar_blancos(entrada)
            if texto:
                casos.append(Caso(f"{prefijo}{indice:02d}", texto, None, fuente))
            continue
        if not isinstance(entrada, dict):
            continue
        texto = str(entrada.get("texto", entrada.get("text", entrada.get("mensaje", "")))).strip()
        if not texto:
            continue
        identificador = str(entrada.get("id") or f"{prefijo}{indice:02d}")
        esperado = etiquetar(entrada.get("esperado", entrada.get("etiqueta", entrada.get("label"))))
        casos.append(Caso(identificador, texto, esperado, fuente))
    return casos


def cargar_bateria(ruta: Path) -> list:
    """Carga la batería de casos de prueba etiquetada."""
    casos = casos_desde_datos(leer_json(ruta), ruta.name, "C")
    if not casos:
        raise SystemExit(f"[error] {ruta.name} no aporta ningún mensaje evaluable")
    return casos


def cargar_mensajes(ruta: Path) -> list:
    """
    Carga mensajes adicionales desde un archivo externo (.txt o .json).

    En texto plano cada mensaje es un párrafo separado por líneas en blanco; las
    líneas que empiezan por '#' son comentarios y una cabecera opcional
    'id: ...' / 'esperado: ...' etiqueta el párrafo.
    """
    try:
        contenido = ruta.read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        raise SystemExit(f"[error] no existe el archivo de mensajes: {ruta}")
    fuente = f"archivo:{ruta.name}"
    if ruta.suffix.lower() == ".json" or contenido.lstrip()[:1] in "[{":
        try:
            datos = json.loads(contenido)
        except json.JSONDecodeError as error:
            raise SystemExit(f"[error] JSON inválido en {ruta.name}: {error}")
        return casos_desde_datos(datos, fuente, "A")
    casos = []
    for indice, parrafo in enumerate((bloque.strip() for bloque in re.split(r"\n\s*\n", contenido)), start=1):
        if not parrafo:
            continue
        lineas = [linea for linea in parrafo.splitlines() if not linea.strip().startswith("#")]
        identificador, esperado = f"A{indice:02d}", None
        while lineas:
            cabecera = re.match(r"\s*(id|esperado|etiqueta)\s*[:=]\s*(\S.*?)\s*$", lineas[0], re.IGNORECASE)
            if not cabecera:
                break
            clave, valor = cabecera.group(1).lower(), cabecera.group(2)
            if clave == "id":
                identificador = valor
            else:
                esperado = etiquetar(valor)
            lineas.pop(0)
        texto = plegar_blancos(" ".join(lineas))
        if texto:
            casos.append(Caso(identificador, texto, esperado, fuente))
    return casos


# ---------------------------------------------------------------------------
# Fase 3 — Motor de evaluación
# ---------------------------------------------------------------------------

def evaluar(texto: str, corpus: Corpus, umbral: Optional[int] = None) -> dict:
    """Aplica reglas y atenuantes; devuelve puntaje, clasificación y trazas."""
    umbral = corpus.umbral if umbral is None else umbral
    normalizado = normalizar(texto)
    puntaje = 0
    coincidencias = []
    for patron in corpus.patrones:
        terminos_activos = [literal for literal, regex in patron.terminos if regex.search(normalizado)]
        golpe_regex = patron.regex.search(normalizado) if patron.regex else None
        if not terminos_activos and not golpe_regex:
            continue
        # Cada patrón cuenta una sola vez por mensaje: el peso representa la
        # categoría completa, no el número de veces que aparece.
        puntaje += patron.aporte
        coincidencias.append(
            {
                "id": patron.identificador,
                "tipo": patron.tipo,
                "clase": "fraude" if patron.clase == "fraude" else "legitimidad",
                "etiqueta": patron.etiqueta,
                "aporte": patron.aporte,
                "terminos_coincidentes": terminos_activos,
                "via_regex": bool(golpe_regex),
                "evidencia_regex": golpe_regex.group(0) if golpe_regex else "",
            }
        )
    return {
        "puntaje": puntaje,
        "umbral": umbral,
        "clasificado": FRAUDE if puntaje >= umbral else LEGITIMO,
        "coincidencias": coincidencias,
    }


def veredicto(esperado: Optional[str], clasificado: str) -> str:
    """Contraste con la etiqueta de referencia; 'fraudulento' es la clase positiva."""
    if esperado not in (FRAUDE, LEGITIMO):
        return "sin_etiqueta"
    if esperado == clasificado:
        return "acierto"
    return "falso_positivo" if clasificado == FRAUDE else "falso_negativo"


def registrar(caso: Caso, corpus: Corpus, umbral: Optional[int] = None) -> dict:
    """Evaluación completa de un caso, incluida su comparación con lo esperado."""
    resultado = evaluar(caso.texto, corpus, umbral)
    resultado.update(
        {
            "id": caso.identificador,
            "fuente": caso.fuente,
            "texto": caso.texto,
            "esperado": caso.esperado,
            "resultado": veredicto(caso.esperado, resultado["clasificado"]),
        }
    )
    return resultado


def metricas_de(resultados: list) -> dict:
    """Totales, precisión y desglose de errores sobre los casos etiquetados."""
    etiquetados = [r for r in resultados if r["esperado"] in (FRAUDE, LEGITIMO)]
    aciertos = sum(1 for r in etiquetados if r["resultado"] == "acierto")
    falsos_positivos = [r for r in etiquetados if r["resultado"] == "falso_positivo"]
    falsos_negativos = [r for r in etiquetados if r["resultado"] == "falso_negativo"]
    por_etiqueta = {}
    for etiqueta in (LEGITIMO, FRAUDE):
        grupo = [r for r in etiquetados if r["esperado"] == etiqueta]
        por_etiqueta[etiqueta] = {
            "total": len(grupo),
            "aciertos": sum(1 for r in grupo if r["resultado"] == "acierto"),
            "puntaje_minimo": min((r["puntaje"] for r in grupo), default=None),
            "puntaje_maximo": max((r["puntaje"] for r in grupo), default=None),
        }
    return {
        "total_evaluados": len(resultados),
        "total_etiquetados": len(etiquetados),
        "sin_etiqueta": len(resultados) - len(etiquetados),
        "aciertos": aciertos,
        "precision_porcentaje": round(100 * aciertos / len(etiquetados), 1) if etiquetados else None,
        "falsos_positivos": len(falsos_positivos),
        "falsos_negativos": len(falsos_negativos),
        "ids_falsos_positivos": [r["id"] for r in falsos_positivos],
        "ids_falsos_negativos": [r["id"] for r in falsos_negativos],
        "por_etiqueta": por_etiqueta,
    }


def barrido_de_umbral(resultados: list, corpus: Corpus, umbral_usado: int) -> list:
    """
    Recalcula las métricas para cada umbral posible (0 … puntaje máximo + 1).

    No vuelve a evaluar los textos: la clasificación solo depende del puntaje ya
    obtenido, así que el barrido es gratuito y muestra dónde está el equilibrio
    entre falsos positivos y falsos negativos.
    """
    etiquetados = [r for r in resultados if r["esperado"] in (FRAUDE, LEGITIMO)]
    if not etiquetados:
        return []
    barra = []
    for umbral in range(0, corpus.peso_maximo + 2):
        aciertos = sum(1 for r in etiquetados if (FRAUDE if r["puntaje"] >= umbral else LEGITIMO) == r["esperado"])
        barra.append(
            {
                "umbral": umbral,
                "aciertos": aciertos,
                "precision_porcentaje": round(100 * aciertos / len(etiquetados), 1),
                "falsos_positivos": sum(1 for r in etiquetados if r["esperado"] == LEGITIMO and r["puntaje"] >= umbral),
                "falsos_negativos": sum(1 for r in etiquetados if r["esperado"] == FRAUDE and r["puntaje"] < umbral),
                "es_umbral_del_json": umbral == corpus.umbral,
                "es_umbral_usado": umbral == umbral_usado,
                "mejor_por_barrido": False,
            }
        )
    min(barra, key=lambda fila: (fila["falsos_positivos"] + fila["falsos_negativos"], fila["umbral"]))["mejor_por_barrido"] = True
    return barra


def patrones_sin_uso(resultados: list, corpus: Corpus) -> list:
    """Términos y regex del JSON que no golpearon en ningún caso: candidatos a revisión."""
    terminos_activos = {
        (coincidencia["id"], termino)
        for resultado in resultados
        for coincidencia in resultado["coincidencias"]
        for termino in coincidencia["terminos_coincidentes"]
    }
    regex_activas = {
        coincidencia["id"]
        for resultado in resultados
        for coincidencia in resultado["coincidencias"]
        if coincidencia["via_regex"]
    }
    informe = []
    for patron in corpus.patrones:
        sin_uso = [literal for literal, _ in patron.terminos if (patron.identificador, literal) not in terminos_activos]
        if patron.regex and patron.identificador not in regex_activas:
            sin_uso.append("regex sin coincidencias")
        if sin_uso:
            informe.append({"id": patron.identificador, "tipo": patron.tipo, "sin_uso": sin_uso})
    return informe


# ---------------------------------------------------------------------------
# Fase 4 — Reportes
# ---------------------------------------------------------------------------

def recorte(texto: str, ancho: int = ANCHO_TEXTO) -> str:
    """Adapta un texto largo a una columna de consola."""
    texto = " ".join(texto.split())
    return texto if len(texto) <= ancho else texto[: ancho - 1] + "…"


def plural(cantidad: int, singular: str, formas: str) -> str:
    """Concuerda una frase con la cantidad: la voz natural no escribe 'mensaje(s)'."""
    return singular if cantidad == 1 else formas


def disparos_cortos(resultado: dict) -> str:
    """Resumen compacto de los patrones que intervinieron: 'R1(+2) R4(+3)'."""
    partes = [
        f"{coincidencia['id'].split('_')[0]}({coincidencia['aporte']:+d})"
        for coincidencia in resultado["coincidencias"]
    ]
    return " ".join(partes) if partes else "-"


def linea_caso(resultado: dict) -> str:
    esperado = resultado["esperado"] or "sin etiqueta"
    return (
        f"[{resultado['id']}] esperado={esperado:<14}-> {resultado['clasificado']:<12}"
        f" puntaje={resultado['puntaje']:>3}  {resultado['resultado']:<15}"
        f" {recorte(disparos_cortos(resultado), 30)}"
    )


def detalle_caso(resultado: dict) -> list:
    lineas = [f"    mensaje: {recorte(resultado['texto'], 104)}"]
    if not resultado["coincidencias"]:
        lineas.append("    ningún patrón del corpus coincide con el mensaje")
    for coincidencia in resultado["coincidencias"]:
        terminos = ", ".join(coincidencia["terminos_coincidentes"]) or "(solo regex)"
        lineas.append(f"    {coincidencia['tipo']:<9} {coincidencia['id']} {coincidencia['aporte']:+d}  {terminos}")
        if coincidencia["evidencia_regex"]:
            lineas.append(f"              evidencia regex: {recorte(coincidencia['evidencia_regex'], 56)}")
    return lineas


def lineas_metricas(resumen: dict) -> list:
    if not resumen["total_etiquetados"]:
        return [
            " RESUMEN DE MÉTRICAS",
            "-" * 96,
            f" Total evaluados ................ {resumen['total_evaluados']}",
            " Ningún mensaje trae etiqueta de referencia: no se calculan aciertos ni errores.",
        ]
    precision = resumen["precision_porcentaje"]
    lineas = [
        " RESUMEN DE MÉTRICAS",
        "-" * 96,
        f" Total evaluados ................ {resumen['total_evaluados']}",
        f" Con etiqueta de referencia .... {resumen['total_etiquetados']}"
        + (f"  (sin etiqueta: {resumen['sin_etiqueta']})" if resumen["sin_etiqueta"] else ""),
        f" Aciertos ...................... {resumen['aciertos']}"
        + (f"   (precisión {precision} %)" if precision is not None else ""),
        f" Falsos positivos .............. {resumen['falsos_positivos']}"
        f"   legítimos marcados como estafa {resumen['ids_falsos_positivos'] or ''}",
        f" Falsos negativos .............. {resumen['falsos_negativos']}"
        f"   estafas no detectadas    {resumen['ids_falsos_negativos'] or ''}",
    ]
    for etiqueta, datos in resumen["por_etiqueta"].items():
        if not datos["total"]:
            lineas.append(f"   · {etiqueta:<12} sin casos con esa etiqueta")
            continue
        lineas.append(
            f"   · {etiqueta:<12} {datos['aciertos']}/{datos['total']} aciertos,"
            f" puntajes entre {datos['puntaje_minimo']} y {datos['puntaje_maximo']}"
        )
    return lineas


def construir_informe(
    resultados: list,
    corpus: Corpus,
    umbral: int,
    meta: dict,
    *,
    con_detalle: bool = True,
    con_barrido: bool = True,
    con_errores: bool = True,
) -> list:
    """Genera las líneas del informe, iguales en consola y en el archivo de texto."""
    resumen = metricas_de(resultados)
    cabecera = [
        "=" * 96,
        " RETO EVALUADO — Detector de mensajes de estafa y phishing (piloto, Tema 1)",
        "=" * 96,
        f" Corpus: {Path(meta['ruta_patrones']).name} · {len(corpus.reglas)} reglas de fraude"
        f" · {len(corpus.atenuantes)} atenuantes · puntaje máximo {corpus.peso_maximo}",
        f" Umbral del JSON: {corpus.umbral} · umbral usado: {umbral}"
        + ("   (sobrescrito por línea de comandos)" if umbral != corpus.umbral else ""),
        f" Generado: {meta['instante']} · casos: {meta['fuente']} · modo: {meta['modo']}",
        "-" * 96,
    ]
    cuerpo = []
    for resultado in resultados:
        cuerpo.append(linea_caso(resultado))
        if con_detalle:
            cuerpo.extend(detalle_caso(resultado))
    lineas = cabecera + cuerpo + ["-" * 96] + lineas_metricas(resumen)
    if con_barrido:
        barra = barrido_de_umbral(resultados, corpus, umbral)
        if barra:
            lineas += ["", " BARRIDO DE UMBRAL — mismo corpus, misma batería", "-" * 96]
            lineas.append("  umbral   aciertos   precisión   falsos pos.   falsos neg.   observación")
            for fila in barra:
                marcas = []
                if fila["es_umbral_del_json"]:
                    marcas.append("umbral del JSON")
                if fila["es_umbral_usado"]:
                    marcas.append("umbral usado")
                if fila["mejor_por_barrido"]:
                    marcas.append("mejor ratio del barrido")
                lineas.append(
                    f"  {fila['umbral']:>5}   {fila['aciertos']:>9}   {fila['precision_porcentaje']:>8} %"
                    f"   {fila['falsos_positivos']:>10}   {fila['falsos_negativos']:>11}   " + " · ".join(marcas)
                )
    if con_errores:
        fallidos = [r for r in resultados if r["resultado"] in ("falso_positivo", "falso_negativo")]
        if fallidos:
            lineas += ["", " CASOS CON DESACUERDO", "-" * 96]
            for resultado in fallidos:
                lineas.append(
                    f"  [{resultado['id']}] {resultado['resultado']}: esperado {resultado['esperado']},"
                    f" obtenido {resultado['clasificado']} con puntaje {resultado['puntaje']}"
                )
                lineas.append(f"     {recorte(resultado['texto'], 88)}")
        sin_uso = patrones_sin_uso(resultados, corpus)
        if sin_uso:
            lineas += ["", " PATRONES SIN COINCIDENCIA EN LA BATERÍA", "-" * 96]
            for entrada in sin_uso:
                lineas.append(f"  {entrada['id']} ({entrada['tipo']}): " + "; ".join(entrada["sin_uso"]))
    if corpus.avisos:
        lineas += ["", " AVISOS DE CARGA DEL CORPUS", "-" * 96]
        lineas += [f"  · {aviso}" for aviso in corpus.avisos]
    return lineas


def escribir_reportes(resultados: list, corpus: Corpus, umbral: int, meta: dict, destino: Path) -> tuple:
    """Deja el JSON auditable y el resumen legible en la carpeta de resultados."""
    destino.mkdir(parents=True, exist_ok=True)
    ruta_json = destino / ARCHIVO_JSON
    ruta_texto = destino / ARCHIVO_TEXTO
    payload = {
        "meta": meta,
        "corpus": {
            "archivo": corpus.origen,
            "umbral_sospecha_json": corpus.umbral,
            "umbral_usado": umbral,
            "puntaje_maximo": corpus.peso_maximo,
            "reglas": [
                {
                    "id": p.identificador,
                    "categoria": p.etiqueta,
                    "peso": p.aporte,
                    "terminos": [t for t, _ in p.terminos],
                    "regex": p.texto_regex,
                }
                for p in corpus.reglas
            ],
            "atenuantes": [
                {
                    "id": p.identificador,
                    "descripcion": p.etiqueta,
                    "ajuste": p.aporte,
                    "terminos": [t for t, _ in p.terminos],
                }
                for p in corpus.atenuantes
            ],
            "avisos_de_carga": corpus.avisos,
        },
        "metricas": metricas_de(resultados),
        "barrido_de_umbral": barrido_de_umbral(resultados, corpus, umbral),
        "patrones_sin_coincidencia": patrones_sin_uso(resultados, corpus),
        "casos": resultados,
    }
    with open(ruta_json, "w", encoding="utf-8") as archivo:
        json.dump(payload, archivo, ensure_ascii=False, indent=2)
    ruta_texto.write_text("\n".join(construir_informe(resultados, corpus, umbral, meta)) + "\n", encoding="utf-8")
    return ruta_json, ruta_texto


# ---------------------------------------------------------------------------
# Interfaz de consola
# ---------------------------------------------------------------------------

def configurar_consola() -> None:
    """
    Prepara la consola de Windows para UTF-8.

    Al abrir el .py con doble clic, la ventana hereda la página de códigos del
    sistema (cp850/cp1252) y un carácter no codificable abortaría el programa
    antes de imprimir nada: se cambia la página de códigos de salida y la
    reconfiguración tolera caracteres sustituyables.
    """
    if sys.platform == "win32":
        try:
            import ctypes

            ctypes.windll.kernel32.SetConsoleOutputCP(65001)
        except Exception:
            pass
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass


def consola_propia() -> bool:
    """True si la ventana de consola se creó solo para este proceso (doble clic)."""
    if sys.platform != "win32" or not sys.stdout.isatty():
        return False
    try:
        import ctypes

        procesos = (ctypes.c_uint32 * 4)()
        return ctypes.windll.kernel32.GetConsoleProcessList(procesos, 4) == 1
    except Exception:
        return False


def pausa_de_salida(forzada: bool = False) -> None:
    """Mantiene la ventana abierta cuando el informe se ejecutó con doble clic."""
    if not (forzada or consola_propia()):
        return
    if not forzada:
        print("\n Sugerencia: para probar mensajes uno a uno usa  python detector_phishing.py --interactivo")
    try:
        input("\n Presiona Enter para cerrar la ventana... ")
    except (EOFError, KeyboardInterrupt):
        pass


def leer_entrada(mensaje: str) -> Optional[str]:
    """Lectura de consola que devuelve None con Ctrl+C o con fin de entrada."""
    try:
        return input(mensaje).strip()
    except (EOFError, KeyboardInterrupt):
        print()
        return None


def leer_cabecera_esperado(entrada: str):
    """
    Detecta la línea 'esperado: legitimo|fraudulento' (o 'etiqueta: ...').

    Devuelve (es_cabecera, etiqueta); la etiqueta es None cuando la línea es una
    cabecera con un valor no reconocido, para poder avisar en pantalla.
    """
    coincidencia = re.match(r"(esperado|etiqueta)\s*[:=]\s*(\S.*)$", entrada, re.IGNORECASE)
    if not coincidencia:
        return False, None
    return True, etiquetar(coincidencia.group(2))


def senal_sencilla(coincidencia: dict) -> str:
    """Una coincidencia del corpus explicada en palabras, sin ids ni regex."""
    etiqueta = coincidencia["etiqueta"] or ""
    if coincidencia["clase"] != "fraude":
        return recorte(etiqueta, 94).lower()
    return SENALES_FRAUDE.get(normalizar(etiqueta), etiqueta.replace("_", " "))


def senales_sencillas(coincidencias: list) -> tuple:
    """Separa las señales que suman sospecha de las que juegan a favor del mensaje."""
    return (
        [senal_sencilla(c) for c in coincidencias if c["aporte"] > 0],
        [senal_sencilla(c) for c in coincidencias if c["aporte"] < 0],
    )


def explicacion_puntaje(resultado: dict) -> str:
    """Por qué el mensaje quedó de un lado o del otro, dicho sin jerga."""
    puntaje, umbral = resultado["puntaje"], resultado["umbral"]
    base = f" Razón: el balance de señales queda en {puntaje}, y se considera estafa a partir de {umbral}."
    if resultado["clasificado"] == FRAUDE:
        return base + " Por eso la recomendación es no interactuar con el mensaje."
    return base + " Por eso se queda del lado de mensaje corriente."


def mostrar(resultado: dict) -> None:
    """Imprime un mensaje suelto hablándole a una persona, sin detalles internos."""
    if TECNICO:
        mostrar_tecnico(resultado)
        return
    print(f"\n Tu mensaje: {recorte(resultado['texto'], 100)}")
    if resultado["clasificado"] == FRAUDE:
        print(" Veredicto: tiene pinta de estafa. No hagas clic, no pagues y no respondas.")
    else:
        print(" Veredicto: tiene pinta de mensaje legítimo. Ante la duda, confirma por un canal oficial.")
    print(explicacion_puntaje(resultado))
    suman, restan = senales_sencillas(resultado["coincidencias"])
    if not suman and not restan:
        print(" Señales encontradas: ninguna de las que este detector conoce.")
    if suman:
        print(" Señales de alerta:")
        print("\n".join(f"   - {senal}" for senal in suman))
    if restan:
        print(" Cosas que juegan a favor de que sea real:")
        print("\n".join(f"   - {senal}" for senal in restan))
    if resultado["esperado"]:
        acierto = resultado["resultado"] == "acierto"
        print(
            f" Lo sabíamos de antemano: debía ser {resultado['esperado']} y el detector "
            f"{'coincide' if acierto else 'se equivoca'}."
        )


def mostrar_tecnico(resultado: dict) -> None:
    """Traza completa del mensaje: ids de patrón, aportes, términos y evidencias."""
    print(f"\n Mensaje [{resultado['id']} · {resultado['fuente']}]: {recorte(resultado['texto'], 100)}")
    print(
        f" Clasificación: {resultado['clasificado']}  "
        f"(puntaje {resultado['puntaje']} frente al umbral {resultado['umbral']})"
    )
    if resultado["esperado"]:
        print(f" Esperado: {resultado['esperado']}  ->  {resultado['resultado']}")
    if not resultado["coincidencias"]:
        print(" Ningún patrón del corpus coincide con este mensaje.")
    for coincidencia in resultado["coincidencias"]:
        terminos = ", ".join(coincidencia["terminos_coincidentes"]) or "(solo regex)"
        print(
            f"   {coincidencia['tipo']} {coincidencia['id']} {coincidencia['aporte']:+d}"
            f"  [{coincidencia['clase']}] {recorte(coincidencia['etiqueta'], 52)}"
        )
        print(f"      términos: {terminos}")
        if coincidencia["evidencia_regex"]:
            print(f"      evidencia: {recorte(coincidencia['evidencia_regex'], 60)}")


def resumen_sencillo(resultados: list) -> list:
    """Cierre de una tanda de mensajes sueltos, en voz natural."""
    resumen = metricas_de(resultados)
    totales = resumen["total_evaluados"]
    fraud = sum(1 for r in resultados if r["clasificado"] == FRAUDE)
    lineas = [
        "",
        f" Balance: {plural(totales, '1 mensaje revisado', f'{totales} mensajes revisados')} ·"
        f" {fraud} con pinta de estafa · {totales - fraud} con pinta legítima.",
    ]
    if resumen["total_etiquetados"]:
        lineas.append(
            f" Comparados con lo que se sabía: coincide {resumen['aciertos']} de"
            f" {resumen['total_etiquetados']} ({resumen['precision_porcentaje']:g} %)."
        )
        escapadas = resumen["falsos_negativos"]
        if escapadas:
            lineas.append(
                f"   - {plural(escapadas, 'se escapó una estafa', f'se escaparon {escapadas} estafas')}:"
                " el detalle está en resultados/ o con --tecnico."
            )
        de_mas = resumen["falsos_positivos"]
        if de_mas:
            lineas.append(
                f"   - {plural(de_mas, 'un mensaje real quedó marcado como estafa', f'{de_mas} mensajes reales quedaron')} "
                "marcados como estafa."
            )
    sin_ref = resumen["sin_etiqueta"]
    if sin_ref:
        lineas.append(
            f" {plural(sin_ref, 'Un mensaje no traía', f'{sin_ref} mensajes no traían')} referencia"
            " y por eso no se comparan."
        )
    lineas.append(" Recuerda: el programa orienta, no decide. Con un tema delicado, verifica por canal oficial.")
    return lineas


def prompt_mensaje(indice: int) -> str:
    """Invitación a escribir: numerada en modo técnico, sencilla en el normal."""
    return f" mensaje[{indice}]> " if TECNICO else " mensaje> "


def modo_interactivo(corpus: Corpus, umbral: int, pausa: bool = True) -> None:
    """REPL de pruebas: se escribe un mensaje y se responde con su traza completa."""
    print("\n Vamos a revisar mensajes uno por uno.")
    print(" Escribe o pega el mensaje y pulsa Enter; te digo si se parece a una estafa.")
    print(" Si ya sabes si era real o mentira, adelántalo con una línea:")
    print("   esperado: legitimo    o    esperado: fraudulento")
    print(" Con 'salir' cerramos la sesión.\n")
    secuencia, esperado_pendiente = 1, None
    while True:
        entrada = leer_entrada(prompt_mensaje(secuencia))
        if entrada is None:
            break
        if not entrada:
            print("   No llegó ningún texto: escribe el mensaje o 'salir' para terminar.")
            continue
        if normalizar(entrada) in ("salir", "exit", "quit", ":q"):
            break
        es_cabecera, etiqueta = leer_cabecera_esperado(entrada)
        if es_cabecera:
            esperado_pendiente = etiqueta
            print(
                f"   Anotado: el próximo mensaje lo compararemos con {esperado_pendiente}."
                if esperado_pendiente
                else "   Esa etiqueta no la entiendo; usa 'esperado: legitimo' o 'esperado: fraudulento'."
            )
            continue
        caso = Caso(f"MAN{secuencia:02d}", entrada, esperado_pendiente, "interactivo")
        esperado_pendiente = None
        mostrar(registrar(caso, corpus, umbral))
        secuencia += 1
    if pausa:
        pausa_de_salida(forzada=True)


# ---------------------------------------------------------------------------
# Flujos de ejecución y menú en consola
# ---------------------------------------------------------------------------

def ejecutar_lote(corpus: Corpus, umbral: int, opciones: argparse.Namespace) -> list:
    """Evalúa la batería etiquetada, imprime el informe y escribe los reportes oficiales."""
    casos = cargar_bateria(opciones.casos)
    resultados = [registrar(caso, corpus, umbral) for caso in casos]
    meta = {
        "instante": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "ruta_patrones": str(opciones.patrones),
        "fuente": Path(opciones.casos).name,
        "modo": "lote",
        "total_casos": len(casos),
    }
    print(
        "\n".join(
            construir_informe(
                resultados,
                corpus,
                umbral,
                meta,
                con_detalle=not opciones.resumen,
                con_barrido=not opciones.sin_barrido,
            )
        )
    )
    if not opciones.sin_reportes:
        ruta_json, ruta_texto = escribir_reportes(resultados, corpus, umbral, meta, opciones.salida)
        print(f"\n Resultados guardados en:\n   {ruta_json}\n   {ruta_texto}")
    return resultados


def ejecutar_puntual(corpus: Corpus, umbral: int, casos: list) -> list:
    """Evalúa mensajes sueltos y muestra su traza, sin tocar los reportes del lote."""
    resultados = []
    for caso in casos:
        resultado = registrar(caso, corpus, umbral)
        resultados.append(resultado)
        mostrar(resultado)
    print("\n" + "-" * 96)
    informe = lineas_metricas(metricas_de(resultados)) if TECNICO else resumen_sencillo(resultados)
    print("\n".join(informe))
    return resultados


def archivos_de_prueba(directorio: Path) -> list:
    """
    Archivos de mensajes del mismo nivel del script: solo `.txt`.

    Los `.json` de la carpeta (`patrones.json` y `casos_de_prueba.json`) son el
    corpus de reglas y la batería del lote; ya entran por `--patrones`, `--casos`
    y el informe de pruebas, así que no aportan mensajes sueltos al selector.
    """
    return sorted(
        (
            ruta
            for ruta in directorio.iterdir()
            if ruta.is_file() and ruta.suffix.lower() == ".txt" and not ruta.name.startswith(".")
        ),
        key=lambda ruta: ruta.name.lower(),
    )


def seleccionar_archivo(directorio: Path) -> Optional[Path]:
    """Selector numerado de archivos; None si se cancela con 0 o se pierde la entrada."""
    candidatos = archivos_de_prueba(directorio)
    if not candidatos:
        print("   No encuentro archivos .txt de mensajes en esta carpeta.")
        return None
    print("\n Archivos con mensajes que hay en esta carpeta:")
    for indice, ruta in enumerate(candidatos, start=1):
        print(f"   {indice}. {ruta.name}")
    print("   0. volver al menú")
    while True:
        eleccion = leer_entrada("   Elige un número> ")
        if eleccion is None or eleccion == "0":
            return None
        if eleccion.isdigit() and 1 <= int(eleccion) <= len(candidatos):
            return candidatos[int(eleccion) - 1]
        print(f"   Ese número no está en la lista: escribe uno entre 0 y {len(candidatos)}.")


def pedir_mensaje_manual(corpus: Corpus, umbral: int, indice: int) -> bool:
    """Pide un mensaje (con cabecera 'esperado:' opcional) y muestra su evaluación."""
    print("\n Pega o escribe el mensaje que quieres revisar: un SMS, un correo o un WhatsApp.")
    print(" Cuando lo tengas escrito, pulsa Enter.")
    print(" Si además sabes si era real o una estafa, adelántalo en una línea aparte:")
    print("   esperado: legitimo    o    esperado: fraudulento")
    print(" Con 0 vuelves al menú.\n")
    esperado = None
    while True:
        entrada = leer_entrada(prompt_mensaje(indice))
        if entrada is None or entrada == "0":
            return False
        if not entrada:
            print("   No llegó ningún texto: escribe el mensaje o 0 para volver al menú.")
            continue
        es_cabecera, etiqueta = leer_cabecera_esperado(entrada)
        if es_cabecera:
            esperado = etiqueta
            print(
                f"   Anotado: compararemos el resultado con {esperado}."
                if esperado
                else "   Esa etiqueta no la entiendo; usa 'esperado: legitimo' o 'esperado: fraudulento'."
            )
            continue
        mostrar(registrar(Caso(f"MAN{indice:02d}", entrada, esperado, "manual"), corpus, umbral))
        return True


def menu_principal(corpus: Corpus, umbral: int, opciones: argparse.Namespace) -> None:
    """Bucle del menú que se muestra al ejecutar el script sin banderas de ejecución."""
    manuales = 0
    while True:
        print("\n" + "=" * 96)
        print(" Detector de mensajes de estafa y phishing")
        print(" Te ayudo a revisar un mensaje que no te cuadra, antes de hacer clic, pagar o responder.")
        print("=" * 96)
        if TECNICO:
            print(f"  corpus: {Path(opciones.patrones).name} · umbral usado: {umbral}"
                  f" (en el JSON: {corpus.umbral}) · batería: {Path(opciones.casos).name}")
        print("   1. Revisar un mensaje que me llegó (escribirlo o pegarlo)")
        print("   2. Revisar los mensajes de un archivo de texto (.txt)")
        print("   3. Ver el informe de las pruebas del ejercicio")
        print("   0. Salir")
        opcion = leer_entrada("\n   Elige una opción> ")
        if opcion is None or normalizar(opcion) in ("0", "salir", "exit", "q"):
            break
        if opcion == "1":
            manuales += pedir_mensaje_manual(corpus, umbral, manuales + 1)
            continue
        if opcion == "2":
            ruta = seleccionar_archivo(BASE_DIR)
            if ruta is None:
                continue
            try:
                casos = cargar_mensajes(ruta)
            except SystemExit as error:
                print(f"   {error}")
                continue
            if not casos:
                print(f"   En {ruta.name} no hay mensajes que revisar.")
                print("   Cada mensaje es un párrafo separado por una línea en blanco.")
                continue
            print(f"\n Reviso lo que está en {ruta.name}: {plural(len(casos), '1 mensaje', f'{len(casos)} mensajes')}.")
            ejecutar_puntual(corpus, umbral, casos)
            continue
        if opcion == "3":
            print("\n A continuación viene el informe de las pruebas: métricas, mensaje por mensaje")
            print(" y el barrido del punto de corte. El mismo texto queda en la carpeta resultados/.")
            try:
                ejecutar_lote(corpus, umbral, opciones)
            except SystemExit as error:
                print(f"   {error}")
            continue
        print("   Esa opción no la tengo: escribe 1, 2 o 3, o 0 para salir.")


# ---------------------------------------------------------------------------
# Línea de comandos
# ---------------------------------------------------------------------------

def construir_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="detector_phishing.py",
        description="Piloto del Reto Evaluado: clasifica mensajes como 'fraudulento' o 'legitimo' "
        "a partir de un corpus JSON de reglas de fraude y atenuantes de legitimidad.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "sin banderas de ejecución se abre el menú en bucle\n"
            "  (revisar un mensaje, cargar un archivo, ver el informe de pruebas)\n"
            "por defecto la consola habla en lenguaje natural; --tecnico saca ids,\n"
            "regex y trazas del corpus. En resultados/ siempre queda el detalle técnico.\n"
            "\n"
            "ejemplos:\n"
            "  python detector_phishing.py\n"
            "  python detector_phishing.py --lote\n"
            "  python detector_phishing.py --mensaje \"Te ganaste un bono, haz clic aquí\"\n"
            "  python detector_phishing.py --archivo mensajes_nuevos.txt\n"
            "  python detector_phishing.py --interactivo\n"
            "  python detector_phishing.py --umbral 3 --resumen\n"
            "  python detector_phishing.py --mensaje \"Hola, ¿nos vemos mañana?\" --tecnico\n"
        ),
    )
    parser.add_argument("--patrones", type=Path, default=RUTA_PATRONES, help="JSON del corpus formal (defecto: patrones.json)")
    parser.add_argument("--casos", type=Path, default=RUTA_CASOS, help="batería etiquetada (defecto: casos_de_prueba.json)")
    parser.add_argument("--lote", action="store_true", help="evalúa la batería sin abrir el menú")
    parser.add_argument("--mensaje", help="clasifica un mensaje dado por argumento y omite la batería")
    parser.add_argument("--esperado", choices=[LEGITIMO, FRAUDE], help="etiqueta de referencia para --mensaje")
    parser.add_argument("--archivo", type=Path, help="archivo de mensajes: .txt (también acepta .json)")
    parser.add_argument("--interactivo", action="store_true", help="sesión interactiva mensaje a mensaje")
    parser.add_argument("--umbral", type=int, help="sobrescribe el umbral_sospecha del JSON")
    parser.add_argument("--salida", type=Path, default=RUTA_RESULTADOS, help="carpeta de reportes (defecto: resultados/)")
    parser.add_argument("--sin-reportes", action="store_true", help="solo consola, no escribe archivos")
    parser.add_argument("--sin-barrido", action="store_true", help="omite la tabla de barrido de umbral")
    parser.add_argument("--resumen", action="store_true", help="consola sin el detalle patrón por patrón")
    parser.add_argument("--sin-pausa", action="store_true", help="no espera Enter al final (para uso en scripts)")
    parser.add_argument(
        "--tecnico",
        "--detalle-tecnico",
        dest="tecnico",
        action="store_true",
        help="muestra en consola ids de patrón, regex y trazas del corpus",
    )
    return parser


def main(argv: Optional[Iterable[str]] = None) -> int:
    global TECNICO
    configurar_consola()
    argumentos = construir_parser().parse_args(argv)
    TECNICO = argumentos.tecnico
    corpus = cargar_patrones(argumentos.patrones)
    umbral = corpus.umbral if argumentos.umbral is None else argumentos.umbral

    if argumentos.interactivo:
        modo_interactivo(corpus, umbral, pausa=not argumentos.sin_pausa)
        return 0

    # Pruebas sueltas: mensaje por argumento o archivo externo. No sobrescriben los
    # reportes de la batería para no mezclar evidencia del informe con pruebas puntuales.
    adicionales = []
    if argumentos.mensaje:
        adicionales.append(Caso("MAN01", argumentos.mensaje, argumentos.esperado, "manual"))
    if argumentos.archivo:
        adicionales.extend(cargar_mensajes(argumentos.archivo))
    if adicionales:
        ejecutar_puntual(corpus, umbral, adicionales)
        if not argumentos.sin_pausa:
            pausa_de_salida()
        return 0
    if argumentos.archivo:
        # Un JSON de reglas pasado como archivo de mensajes no aporta casos: mejor
        # decirlo que abrir el menú como si no se hubiera pedido nada.
        print(f"\n En {Path(argumentos.archivo).name} no hay mensajes que revisar.")
        print(" ¿Será el archivo de reglas? Para la batería usa --casos o --lote.")
        if not argumentos.sin_pausa:
            pausa_de_salida()
        return 0

    # Sin banderas de ejecución: con consola disponible se abre el menú en bucle;
    # con --lote o con la entrada redirigida se evalúa la batería de una vez.
    if argumentos.lote or not sys.stdin.isatty():
        ejecutar_lote(corpus, umbral, argumentos)
    else:
        menu_principal(corpus, umbral, argumentos)
    if not argumentos.sin_pausa:
        pausa_de_salida()
    return 0


if __name__ == "__main__":
    # Con doble clic la ventana se cierra al terminar el proceso: cualquier error,
    # incluido un archivo que falta, debe poder leerse antes de que se apague.
    try:
        sys.exit(main())
    except SystemExit as salida:
        codigo = salida.code if isinstance(salida.code, int) else (0 if salida.code is None else 1)
        if codigo:
            pausa_de_salida()
        raise
    except Exception:
        traceback.print_exc()
        pausa_de_salida()
        sys.exit(1)
