"""Benchmark Tema 2: mide tiempo de ejecución y memoria pico de cada lenguaje.

Ejecuta el MISMO algoritmo (multiplicación de matrices, N configurable) en cada
lenguaje disponible, verifica que la salida sea idéntica y genera:
    - resultados/resultados.csv      (todas las corridas)
    - resultados/tabla_resultados.md (tabla comparativa lista para el informe)

Uso (desde la carpeta benchmark_matrices):
    pip install -r requirements.txt
    python medir.py                # N=500, 1 calentamiento + 5 corridas
    python medir.py --n 300 --corridas 3

Los lenguajes cuya herramienta no esté instalada se marcan "no ejecutado".
La Persona B completa las entradas de Rust y Mojo en COMANDOS (ver abajo).

Qué se mide:
    - Tiempo: reloj de pared (ms) del proceso completo, incluido el arranque del
      intérprete/binario. También se guarda el tiempo interno que imprime cada
      programa por stderr (solo el cálculo).
    - Memoria pico (MB): máximo del conjunto de trabajo del proceso y sus hijos.
      Linux: VmHWM (pico real del kernel). Windows: peak_wset. Otros: RSS muestreado.
"""
import argparse
import csv
import os
import platform
import shutil
import statistics
import subprocess
import sys
import time

import psutil

RAIZ = os.path.dirname(os.path.abspath(__file__))
DIR_RES = os.path.join(RAIZ, "resultados")


def py(*partes):
    return os.path.join(RAIZ, *partes)


# Cada entrada: nombre -> (paradigma, mecanismo, ejecutable requerido, comando base)
# El comando recibe N al final. Rust y Mojo: descomentar cuando existan los archivos.
COMANDOS = {
    "R": (
        "Funcional, vectorizado (se usan bucles imperativos)",
        "Interpretado / Bytecode VM (GNU R)",
        "Rscript",
        ["Rscript", py("r", "matmul.R")],
    ),
    "Python": (
        "Multiparadigma (OO, imperativo, funcional)",
        "Interpretado (CPython / VM)",
        sys.executable,
        [sys.executable, py("python", "matmul.py")],
    ),
    # --- Persona B: ajustar rutas/comandos reales ---
    # "Rust": (
    #     "Multiparadigma (funcional, imperativo)",
    #     "Compilación nativa (LLVM)",
    #     py("rust", "matmul.exe" if os.name == "nt" else "matmul"),
    #     [py("rust", "matmul.exe" if os.name == "nt" else "matmul")],
    # ),
    # "Mojo": (
    #     "Multiparadigma",
    #     "Compilación nativa / MLIR + LLVM (CPU / GPU)",
    #     "mojo",
    #     ["mojo", "run", py("mojo", "matmul.mojo")],
    # ),
}

ORDEN = ["R", "Python", "Rust", "Mojo"]

# Salidas correctas conocidas (ver ESPECIFICACION.md). Si N está aquí, cada lenguaje se valida contra ellas.
REFERENCIA = {
    10: "N=10 suma=47626 traza=4470 pares=66",
    100: "N=100 suma=47993996 traza=479772 pares=4862",
    300: "N=300 suma=1295958144 traza=4319889 pares=41180",
    500: "N=500 suma=6000006006 traza=11999910 pares=145822",
}

# Datos de la tabla modelo del enunciado para los lenguajes aún sin comando.
PENDIENTES = {
    "Rust": ("Multiparadigma (funcional, imperativo)", "Compilación nativa (LLVM)"),
    "Mojo": ("Multiparadigma", "Compilación nativa / MLIR + LLVM (CPU / GPU)"),
}


def memoria_proceso(p):
    """Pico de memoria (bytes) de un proceso, según el sistema operativo."""
    try:
        if sys.platform.startswith("linux"):
            with open(f"/proc/{p.pid}/status") as f:
                for linea in f:
                    if linea.startswith("VmHWM:"):
                        return int(linea.split()[1]) * 1024
        info = p.memory_info()
        return getattr(info, "peak_wset", info.rss)
    except (psutil.Error, OSError):
        return 0


def pico_windows(proc):
    """Pico de memoria (bytes) leído con el handle del proceso ya terminado (solo Windows).

    Respaldo para programas tan rápidos que el muestreo cada 5 ms no los alcanzó.
    Solo mide el proceso lanzado, no sus hijos.
    """
    try:
        import ctypes
        from ctypes import wintypes

        class PMC(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        fn = ctypes.WinDLL("psapi").GetProcessMemoryInfo
        fn.argtypes = [wintypes.HANDLE, ctypes.POINTER(PMC), wintypes.DWORD]
        fn.restype = wintypes.BOOL
        pmc = PMC()
        pmc.cb = ctypes.sizeof(pmc)
        if fn(int(proc._handle), ctypes.byref(pmc), pmc.cb):
            return pmc.PeakWorkingSetSize
    except Exception:
        pass
    return 0


def ejecutar(comando):
    """Corre el comando y devuelve (ms de pared, MB pico, stdout, stderr, código de salida)."""
    inicio = time.perf_counter()
    proc = subprocess.Popen(comando, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    ps = psutil.Process(proc.pid)
    pico = 0
    while proc.poll() is None:
        try:
            arbol = [ps] + ps.children(recursive=True)
        except psutil.Error:
            arbol = [ps]
        pico = max(pico, sum(memoria_proceso(q) for q in arbol))
        time.sleep(0.005)
    pared = (time.perf_counter() - inicio) * 1000
    salida, errores = proc.communicate()
    if pico == 0 and os.name == "nt":
        pico = pico_windows(proc)
    return pared, pico / (1024 * 1024), salida.strip(), errores.strip(), proc.returncode


def tiempo_interno(stderr):
    for linea in stderr.splitlines():
        if linea.startswith("tiempo_interno_ms="):
            return float(linea.split("=")[1])
    return None


def info_sistema():
    cpu = platform.processor() or platform.machine()
    if sys.platform.startswith("linux"):
        try:
            with open("/proc/cpuinfo") as f:
                for l in f:
                    if l.startswith("model name"):
                        cpu = l.split(":", 1)[1].strip()
                        break
        except OSError:
            pass
    return {
        "CPU": cpu,
        "Núcleos (físicos/lógicos)": f"{psutil.cpu_count(logical=False)}/{psutil.cpu_count()}",
        "RAM total (GB)": f"{psutil.virtual_memory().total / 1024**3:.1f}",
        "Sistema operativo": f"{platform.system()} {platform.release()} ({platform.version()})",
        "Python": platform.python_version(),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=500)
    ap.add_argument("--corridas", type=int, default=5)
    ap.add_argument("--calentamiento", type=int, default=1)
    args = ap.parse_args()

    sistema = info_sistema()
    print("== Condiciones de prueba ==")
    for k, v in sistema.items():
        print(f"{k}: {v}")
    print(f"N={args.n}, calentamiento={args.calentamiento}, corridas={args.corridas}\n")

    filas, salidas, crudo = [], {}, []
    for nombre in ORDEN:
        if nombre not in COMANDOS:
            par, mec = PENDIENTES[nombre]
            filas.append((nombre, par, mec, "—", "—", "—", "pendiente (Persona B)"))
            continue
        paradigma, mecanismo, requerido, base = COMANDOS[nombre]
        if not (os.path.isfile(requerido) or shutil.which(requerido)):
            print(f"[{nombre}] '{requerido}' no encontrado: no ejecutado")
            filas.append((nombre, paradigma, mecanismo, "—", "—", "—", "no ejecutado"))
            continue
        cmd = base + [str(args.n)]
        fallo = None
        for _ in range(args.calentamiento):
            _, _, out, err, rc = ejecutar(cmd)
            if rc != 0 or not out:
                fallo = f"código de salida {rc}. {err[-300:]}"
                break
        tiempos, internos, mems = [], [], []
        for i in range(args.corridas if fallo is None else 0):
            pared, mb, out, err, rc = ejecutar(cmd)
            if rc != 0 or not out:
                fallo = f"código de salida {rc}. {err[-300:]}"
                break
            salidas[nombre] = out
            tiempos.append(pared)
            mems.append(mb)
            ti = tiempo_interno(err)
            if ti is not None:
                internos.append(ti)
            crudo.append((nombre, i + 1, round(pared, 3), ti, round(mb, 2), out))
            print(f"[{nombre}] corrida {i+1}: {pared:.1f} ms, {mb:.1f} MB, salida: {out}")
        if fallo is not None:
            print(f"[{nombre}] FALLÓ: {fallo}")
            salidas.pop(nombre, None)
            filas.append((nombre, paradigma, mecanismo, "—", "—", "—", "falló"))
            continue
        if max(mems) == 0:
            print(f"[{nombre}] aviso: no se pudo capturar la memoria (proceso demasiado rápido)")
        desv = statistics.stdev(tiempos) if len(tiempos) > 1 else 0.0
        filas.append((nombre, paradigma, mecanismo, f"{statistics.mean(tiempos):.1f}",
                      f"{max(mems):.1f}" if max(mems) > 0 else "no medida",
                      f"{desv:.1f}", "ok"))

    coincide = len(salidas) >= 2 and len(set(salidas.values())) == 1
    ref = REFERENCIA.get(args.n)
    correcta = ref is None or (len(salidas) > 0 and all(s == ref for s in salidas.values()))
    veredicto = "sí" if coincide else "NO"
    print(f"\nLenguajes con salida válida: {len(salidas)} de {len(ORDEN)}")
    if len(salidas) < 2:
        print("Aviso: con menos de 2 lenguajes no se puede comparar salidas.")
    print("Salidas idénticas entre lenguajes:", "SÍ" if coincide else f"NO -> {salidas}")
    if ref is not None:
        print("Coinciden con el valor de referencia:", "SÍ" if correcta else f"NO (esperado: {ref})")
    coincide = coincide and correcta

    os.makedirs(DIR_RES, exist_ok=True)
    with open(os.path.join(DIR_RES, "resultados.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["lenguaje", "corrida", "tiempo_pared_ms", "tiempo_interno_ms", "memoria_pico_mb", "salida"])
        w.writerows(crudo)

    lineas = ["# Tabla comparativa de benchmarking", "", "**Condiciones de prueba**", ""]
    lineas += [f"- {k}: {v}" for k, v in sistema.items()]
    lineas += [f"- Algoritmo: multiplicación de matrices enteras N×N, N={args.n}",
               f"- Corridas: {args.corridas} (+{args.calentamiento} de calentamiento descartada)",
               f"- Lenguajes con salida válida: {len(salidas)} de {len(ORDEN)}",
               f"- Salidas idénticas entre lenguajes y con la referencia: {'sí' if coincide else 'NO'}", "",
               "| Lenguaje | Paradigma dominante | Mecanismo de ejecución y compilación | Tiempo de ejecución promedio (ms) | Consumo de memoria pico (MB) | Desv. est. (ms) | Estado |",
               "|---|---|---|---|---|---|---|"]
    lineas += ["| " + " | ".join(f) + " |" for f in filas]
    with open(os.path.join(DIR_RES, "tabla_resultados.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lineas) + "\n")
    print("\n" + "\n".join(lineas))
    return 0 if coincide else 1


if __name__ == "__main__":
    sys.exit(main())
