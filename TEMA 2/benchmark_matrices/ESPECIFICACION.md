# Especificación del algoritmo de benchmarking (contrato para los 4 lenguajes)

**Algoritmo:** multiplicación de matrices enteras cuadradas `C = A × B`, de tamaño `N × N`, con **tres bucles anidados explícitos** (sin librerías de álgebra lineal, sin SIMD manual, sin paralelismo). Complejidad O(N³): con N = 500 son 125 000 000 multiplicaciones-suma.

**Por qué este algoritmo:** es fácil de explicar, solo necesita bucles, condicionales, subprogramas y arreglos (justo las estructuras que se analizan sintácticamente), y su costo depende casi por completo de cómo cada lenguaje ejecuta un bucle escalar.

## Reglas obligatorias (para que la comparación sea justa)

1. **Índices desde 0** en las fórmulas (R usa 1: restar 1 al generar los datos).
2. **Datos deterministas, sin números aleatorios:**
   - `A[i][j] = (7*i + 3*j) mod 17`
   - `B[i][j] = (5*i + 11*j + 2) mod 13`
3. **Enteros de 64 bits.** Con N = 500 la suma de `C` es 6 000 006 006, que **excede 2³¹**. En Rust usar `i64`/`u64`; en Mojo `Int` (64 bits) o `Int64`. Un `i32` desborda y da otra salida.
4. **Triple bucle `i, j, k`** con un acumulador por celda (`acumulado += A[i][k] * B[k][j]`), exactamente como en `python/matmul.py`.
5. **Cuatro subprogramas** con estos nombres (en la medida en que cada lenguaje lo permita): `generar_a`, `generar_b`, `multiplicar`, `resumir`.
6. **`resumir`** recorre `C` una vez y calcula: `suma` (todos los elementos), `traza` (diagonal) y `pares` (cuántos elementos son pares; esto introduce condicionales dentro de bucles).
7. **N** por argumento de línea de comandos; por defecto **500**.
8. **Salida por stdout, una sola línea, formato exacto:**
   ```
   N=500 suma=6000006006 traza=11999910 pares=145822
   ```
9. **Tiempo interno (opcional pero recomendado)** por **stderr**, línea `tiempo_interno_ms=<número>`. `stdout` debe quedar idéntico entre lenguajes; `medir.py` lo compara.

## Valores de referencia (para validar su implementación)

| N   | suma        | traza     | pares   |
|-----|-------------|-----------|---------|
| 10  | 47626       | 4470      | 66      |
| 100 | 47993996    | 479772    | 4862    |
| 300 | 1295958144  | 4319889   | 41180   |
| 500 | 6000006006  | 11999910  | 145822  |

Estos valores se obtuvieron con Python y R y se contrastaron con un cálculo independiente; si Rust o Mojo no dan exactamente esto, hay un error (casi siempre desbordamiento de entero o índices desde 1).

## Cómo están conectados Rust y Mojo al benchmark

En `medir.py`, el diccionario `COMANDOS` ya incluye las entradas `"Rust"` y `"Mojo"`:
- **Rust (`rust/matmul.rs`):** debe compilarse previamente en modo release (`rustc -O rust/matmul.rs -o rust/matmul.exe` en Windows, o `rustc -O rust/matmul.rs -o rust/matmul` en Linux/macOS/WSL).
- **Mojo (`mojo/matmul.mojo`):** si existe un binario compilado (`mojo/matmul` o `mojo/matmul.exe` generado con `mojo build`), `medir.py` lo ejecuta directamente; de lo contrario, utiliza `mojo run mojo/matmul.mojo`.
