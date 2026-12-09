# Benchmark Tema 2: multiplicación de matrices en R, Python, Rust y Mojo

```text
███████╗██╗███╗   ██╗████████╗ █████╗ ██╗  ██╗██╗███████╗
██╔════╝██║████╗  ██║╚══██╔══╝██╔══██╗╚██╗██╔╝██║██╔════╝
███████╗██║██╔██╗ ██║   ██║   ███████║ ╚███╔╝ ██║███████╗
╚════██║██║██║╚██╗██║   ██║   ██╔══██║ ██╔██╗ ██║╚════██║
███████║██║██║ ╚████║   ██║   ██║  ██║██╔╝ ██╗██║███████║
╚══════╝╚═╝╚═╝  ╚═══╝   ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝╚═╝╚══════╝
```

**Grupo:** Sintaxis

**Eslogan**: "La lógica detrás del código."

* **Aarom Luces** - Sección 1 (Líder)
* **Angie Urrieta** - Sección 1
* **Miguel Rivas** - Sección 1
* **Lisbelis Yemes** - Sección 3

Reparto interno: una persona implementa y analiza Python y R (algoritmo, plantilla de benchmarking, repositorio);
la otra implementa y analiza Rust y Mojo y hace la corrida final unificada de los cuatro lenguajes.

---

## Estructura

```text
benchmark_matrices/
├── README.md               Esta guía
├── ESPECIFICACION.md       Contrato del algoritmo (entrada, salida, valores de referencia)
├── medir.py                Mide tiempo y memoria pico de todos los lenguajes
├── requirements.txt        Dependencias del script (psutil)
├── python/matmul.py        Implementación en Python
├── r/matmul.R              Implementación en R
├── rust/                   Implementación en Rust (Persona B)
├── mojo/                   Implementación en Mojo (Persona B)
└── resultados/             Se crea al correr medir.py: resultados.csv y tabla_resultados.md
```

## Requisitos

| Herramienta | Uso | Verificar |
|---|---|---|
| Python 3.10 o superior | Programa Python y script de medición | `python --version` |
| R 4.1 o superior | Programa R | `Rscript --version` |
| Rust (rustc / cargo) | Programa Rust | `rustc --version` |
| Mojo | Programa Mojo | `mojo --version` |

## Cómo ejecutar cada programa

Los comandos se escriben desde la carpeta `TEMA 2/benchmark_matrices`. El argumento es `N` (por defecto 500).

```bash
python python/matmul.py 500
Rscript r/matmul.R 500
```

Salida esperada, una sola línea:

```text
N=500 suma=6000006006 traza=11999910 pares=145822
```

El tiempo interno del cálculo sale por la salida de error (`tiempo_interno_ms=...`).
Rust y Mojo: instrucciones de compilación y ejecución en `rust/` y `mojo/` (las completa la Persona B).

## Cómo reproducir el benchmark

```bash
python -m pip install -r requirements.txt
python medir.py                      # N=500, 1 calentamiento + 5 corridas
python medir.py --n 300 --corridas 3
```

Para que la tabla sea válida:

1. Usar **una sola computadora** para los cuatro lenguajes, con la misma configuración.
2. Conectar el equipo a la corriente, cerrar otros programas y no usarlo durante la medición.
3. Compilar Rust en modo `release`.
4. Confirmar que el script imprime `Salidas idénticas entre lenguajes: SÍ`.
5. CPU, RAM y sistema operativo quedan registrados en `resultados/tabla_resultados.md`.

El script mide el tiempo de pared del proceso completo (incluye el arranque del intérprete o binario) y la memoria
pico del proceso y sus hijos (Linux: `VmHWM`; Windows: `peak_wset`).

---

## Paso a paso para probar en Windows (PowerShell)

1. **Instalar R** (una sola vez): descargar desde https://cran.r-project.org/bin/windows/base/ y aceptar las opciones por defecto.
   Agregar al `PATH` la carpeta `bin` de R (por ejemplo `C:\Program Files\R\R-4.x.x\bin`) en *Configuración > Variables de entorno*
   y reabrir PowerShell o VS Code.
2. **Abrir la terminal en** `TEMA 2/benchmark_matrices` (en VS Code: clic derecho en la carpeta > *Open in Integrated Terminal*).
3. **Comprobar herramientas:** `python --version` y `Rscript --version`.
4. **Prueba rápida (N=10).** Ambos deben imprimir exactamente `N=10 suma=47626 traza=4470 pares=66`:
   ```powershell
   python python/matmul.py 10
   Rscript r/matmul.R 10
   ```
5. **Prueba completa (N=500).** Debe imprimir `N=500 suma=6000006006 traza=11999910 pares=145822` y, aparte, `tiempo_interno_ms=...`:
   ```powershell
   python python/matmul.py 500
   Rscript r/matmul.R 500
   ```
6. **Benchmark.** Primero una prueba corta y luego la completa:
   ```powershell
   python -m pip install -r requirements.txt
   python medir.py --n 300 --corridas 3
   python medir.py
   ```
   Debe terminar con `Salidas idénticas entre lenguajes: SÍ` y crear la carpeta `resultados/`.

Problemas frecuentes:

- `Rscript no se reconoce como comando`: R no está en el `PATH` (paso 1) o no se reabrió la terminal.
- `python no se reconoce`: probar `py` en su lugar.
- La tabla muestra `no ejecutado` para un lenguaje: falta esa herramienta o no está en el `PATH`.
- Resultados muy variables: conectar el cargador, plan de energía en "Mejor rendimiento", cerrar navegador y otros programas.
