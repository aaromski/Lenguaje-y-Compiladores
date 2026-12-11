"""Benchmark Tema 2 - Multiplicación de matrices enteras (versión Mojo).

Calcula C = A x B con tres bucles anidados explícitos (sin librerías de álgebra
lineal, sin SIMD manual y sin paralelismo, para comparar el rendimiento escalar).

Datos deterministas (índices desde 0), idénticos en los cuatro lenguajes:
    A[i][j] = (7*i + 3*j) mod 17
    B[i][j] = (5*i + 11*j + 2) mod 13

Nota: la suma de C supera 2^31 con N=500; se usan enteros de 64 bits (Int64).

Salida (stdout, idéntica en R, Python, Rust y Mojo):
    N=<n> suma=<suma de C> traza=<traza de C> pares=<cantidad de elementos pares de C>
El tiempo interno se imprime por stderr para no alterar la salida comparable.

Uso:  mojo run mojo/matmul.mojo [N]      (N por defecto = 500)
"""

from std.collections import List
from std.sys import argv, stderr
from std.time import perf_counter_ns


def generar_a(n: Int) -> List[List[Int64]]:
    """Subprograma: construye A[i][j] = (7i + 3j) mod 17."""
    var a = List[List[Int64]](capacity=n)
    for i in range(n):
        var fila = List[Int64](capacity=n)
        for j in range(n):
            fila.append((7 * Int64(i) + 3 * Int64(j)) % 17)
        a.append(fila^)
    return a^


def generar_b(n: Int) -> List[List[Int64]]:
    """Subprograma: construye B[i][j] = (5i + 11j + 2) mod 13."""
    var b = List[List[Int64]](capacity=n)
    for i in range(n):
        var fila = List[Int64](capacity=n)
        for j in range(n):
            fila.append((5 * Int64(i) + 11 * Int64(j) + 2) % 13)
        b.append(fila^)
    return b^


def multiplicar(
    a: List[List[Int64]], b: List[List[Int64]], n: Int
) -> List[List[Int64]]:
    """Subprograma: producto matricial con triple bucle (O(n^3))."""
    var c = List[List[Int64]](capacity=n)
    for i in range(n):
        var fila = List[Int64](capacity=n)
        for j in range(n):
            var acumulado: Int64 = 0
            for k in range(n):
                acumulado += a[i][k] * b[k][j]
            fila.append(acumulado)
        c.append(fila^)
    return c^


def resumir(c: List[List[Int64]], n: Int) -> Tuple[Int64, Int64, Int64]:
    """Subprograma: suma, traza y cantidad de elementos pares (usa condicional)."""
    var suma: Int64 = 0
    var traza: Int64 = 0
    var pares: Int64 = 0
    for i in range(n):
        for j in range(n):
            var valor = c[i][j]
            suma += valor
            if i == j:
                traza += valor
            if valor % 2 == 0:
                pares += 1
    return (suma, traza, pares)


def main() raises:
    var args = argv()
    var n: Int = Int(args[1]) if len(args) > 1 else 500

    var inicio = perf_counter_ns()
    var a = generar_a(n)
    var b = generar_b(n)
    var c = multiplicar(a, b, n)
    var res = resumir(c, n)
    var fin = perf_counter_ns()

    var suma = res[0]
    var traza = res[1]
    var pares = res[2]
    var tiempo_ms = Float64(fin - inicio) / 1_000_000.0

    print("N=", n, " suma=", suma, " traza=", traza, " pares=", pares, sep="")
    print("tiempo_interno_ms=", tiempo_ms, sep="", file=stderr)
