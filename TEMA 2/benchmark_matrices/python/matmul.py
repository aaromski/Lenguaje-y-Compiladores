"""Benchmark Tema 2 - Multiplicación de matrices enteras (versión Python).

Calcula C = A x B con tres bucles anidados explícitos (sin NumPy, a propósito:
queremos medir el costo del intérprete, no de una librería en C).

Datos deterministas (índices desde 0), idénticos en los cuatro lenguajes:
    A[i][j] = (7*i + 3*j) mod 17
    B[i][j] = (5*i + 11*j + 2) mod 13

Nota: la suma de C supera 2^31 con N=500; en Rust/Mojo usar enteros de 64 bits.

Salida (stdout, idéntica en R, Python, Rust y Mojo):
    N=<n> suma=<suma de C> traza=<traza de C> pares=<cantidad de elementos pares de C>
El tiempo interno se imprime por stderr para no alterar la salida comparable.

Uso:  python matmul.py [N]      (N por defecto = 500)
"""
import sys
import time


def generar_a(n):
    """Subprograma: construye A[i][j] = (7i + 3j) mod 17."""
    a = []
    for i in range(n):
        fila = []
        for j in range(n):
            fila.append((7 * i + 3 * j) % 17)
        a.append(fila)
    return a


def generar_b(n):
    """Subprograma: construye B[i][j] = (5i + 11j + 2) mod 13."""
    b = []
    for i in range(n):
        fila = []
        for j in range(n):
            fila.append((5 * i + 11 * j + 2) % 13)
        b.append(fila)
    return b


def multiplicar(a, b, n):
    """Subprograma: producto matricial con triple bucle (O(n^3))."""
    c = [[0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            acumulado = 0
            for k in range(n):
                acumulado += a[i][k] * b[k][j]
            c[i][j] = acumulado
    return c


def resumir(c, n):
    """Subprograma: suma, traza y cantidad de elementos pares (usa condicional)."""
    suma = 0
    traza = 0
    pares = 0
    for i in range(n):
        for j in range(n):
            valor = c[i][j]
            suma += valor
            if i == j:
                traza += valor
            if valor % 2 == 0:
                pares += 1
    return suma, traza, pares


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 500
    inicio = time.perf_counter()
    a = generar_a(n)
    b = generar_b(n)
    c = multiplicar(a, b, n)
    suma, traza, pares = resumir(c, n)
    fin = time.perf_counter()
    print(f"N={n} suma={suma} traza={traza} pares={pares}")
    print(f"tiempo_interno_ms={(fin - inicio) * 1000:.3f}", file=sys.stderr)


if __name__ == "__main__":
    main()
