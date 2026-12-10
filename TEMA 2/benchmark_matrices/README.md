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
├── rust/matmul.rs          Implementación en Rust
├── mojo/matmul.mojo        Implementación en Mojo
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
# Python
python python/matmul.py 500

# R
Rscript r/matmul.R 500

# Rust (compilar primero en modo release)
rustc -O rust/matmul.rs -o rust/matmul.exe   # Windows
./rust/matmul.exe 500                        # Windows
rustc -O rust/matmul.rs -o rust/matmul       # Linux / macOS / WSL
./rust/matmul 500                            # Linux / macOS / WSL

# Mojo (ejecución directa o compilado en binario nativo)
mojo run mojo/matmul.mojo 500
mojo build mojo/matmul.mojo -o mojo/matmul   # opcional: binario nativo (medir.py lo usa si existe)
./mojo/matmul 500
```

Salida esperada, una sola línea:

```text
N=500 suma=6000006006 traza=11999910 pares=145822
```

El tiempo interno del cálculo sale por la salida de error (`tiempo_interno_ms=...`).
Nota sobre Mojo en Windows: Mojo aún no cuenta con soporte nativo para Windows; si trabajas en Windows, puedes ejecutar los cuatro lenguajes dentro de **WSL 2 (Ubuntu)** para mantener exactamente el mismo entorno y sistema operativo en la comparativa.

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

## Paso a paso para probar en Windows (PowerShell) y WSL

1. **Instalar herramientas** (una sola vez):
   - **R:** descargar desde https://cran.r-project.org/bin/windows/base/, aceptar las opciones por defecto y agregar al `PATH` la carpeta `bin` (por ejemplo `C:\Program Files\R\R-4.x.x\bin`) en *Configuración > Variables de entorno*.
   - **Rust:** instalar desde https://rustup.rs/ (`rustup-init.exe`) y reabrir la terminal para disponer de `rustc`.
   - **Mojo (vía WSL 2 en Windows, o nativo en Linux/macOS):** instalar WSL 2 (`wsl --install` en PowerShell como Administrador) con Ubuntu, y dentro de Ubuntu instalar Modular/Mojo (`curl -ssL https://magic.modular.com/ | bash` y luego `modular install mojo` o mediante `pixi`/`magic`). Si deseas medir los cuatro lenguajes bajo el mismo entorno en Windows, instala también Python, R y Rust dentro de Ubuntu/WSL y corre `medir.py` desde allí.
2. **Abrir la terminal en** `TEMA 2/benchmark_matrices` (en VS Code: clic derecho en la carpeta > *Open in Integrated Terminal*).
3. **Comprobar herramientas:**
   ```powershell
   python --version
   Rscript --version
   rustc --version
   mojo --version   # en Linux / macOS / WSL
   ```
4. **Compilar Rust en modo release** (y opcionalmente Mojo):
   ```powershell
   rustc -O rust/matmul.rs -o rust/matmul.exe   # en Linux/WSL: -o rust/matmul
   ```
   En Linux/macOS/WSL también puedes compilar Mojo (opcional, `medir.py` usará el binario si existe o `mojo run` si no):
   ```bash
   mojo build mojo/matmul.mojo -o mojo/matmul
   ```
5. **Prueba rápida (N=10).** Todos deben imprimir exactamente `N=10 suma=47626 traza=4470 pares=66`:
   ```powershell
   python python/matmul.py 10
   Rscript r/matmul.R 10
   .\rust\matmul.exe 10
   ```
   En Linux/macOS/WSL:
   ```bash
   ./rust/matmul 10
   mojo run mojo/matmul.mojo 10
   ```
6. **Prueba completa (N=500).** Todos deben imprimir `N=500 suma=6000006006 traza=11999910 pares=145822` y, aparte, `tiempo_interno_ms=...`:
   ```powershell
   python python/matmul.py 500
   Rscript r/matmul.R 500
   .\rust\matmul.exe 500
   ```
   En Linux/macOS/WSL:
   ```bash
   ./rust/matmul 500
   mojo run mojo/matmul.mojo 500
   ```
7. **Benchmark.** Primero una prueba corta y luego la completa:
   ```powershell
   python -m pip install -r requirements.txt
   python medir.py --n 300 --corridas 3
   python medir.py
   ```
   Debe terminar con `Salidas idénticas entre lenguajes: SÍ` y crear la carpeta `resultados/`.

Problemas frecuentes:

- `Rscript no se reconoce como comando`: R no está en el `PATH` (paso 1) o no se reabrió la terminal.
- `rustc no se reconoce como comando`: falta instalar Rust (`rustup`) o reabrir la terminal tras instalarlo.
- `mojo` no encontrado en Windows: Mojo requiere Linux, macOS o WSL 2.
- `python no se reconoce`: probar `py` (en Windows) o `python3` (en Linux/WSL).
- La tabla muestra `no ejecutado` para un lenguaje: falta esa herramienta, no está en el `PATH`, o en el caso de Rust no se compiló `rust/matmul.exe` (`rust/matmul` en Linux/macOS).
- Resultados muy variables: conectar el cargador, plan de energía en "Mejor rendimiento", cerrar navegador y otros programas.
