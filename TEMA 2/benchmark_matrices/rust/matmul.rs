// Benchmark Tema 2 - Multiplicación de matrices enteras (versión Rust).
//
// Calcula C = A x B con tres bucles anidados explícitos (sin librerías de
// álgebra lineal, sin SIMD manual y sin paralelismo, para medir el rendimiento
// de bucles escalares compilados).
//
// Datos deterministas (índices desde 0), idénticos en los cuatro lenguajes:
//     A[i][j] = (7*i + 3*j) mod 17
//     B[i][j] = (5*i + 11*j + 2) mod 13
//
// Nota: la suma de C supera 2^31 con N=500; se usan enteros de 64 bits (i64).
//
// Salida (stdout, idéntica en R, Python, Rust y Mojo):
//     N=<n> suma=<suma de C> traza=<traza de C> pares=<cantidad de elementos pares de C>
// El tiempo interno se imprime por stderr para no alterar la salida comparable.
//
// Compilación (release):
//     rustc -O rust/matmul.rs -o rust/matmul.exe   (Windows)
//     rustc -O rust/matmul.rs -o rust/matmul       (Linux / macOS)
// Uso:
//     ./rust/matmul [N]   (N por defecto = 500)

use std::env;
use std::time::Instant;

/// Subprograma: construye A[i][j] = (7i + 3j) mod 17.
fn generar_a(n: usize) -> Vec<Vec<i64>> {
    let mut a = Vec::with_capacity(n);
    for i in 0..n {
        let mut fila = Vec::with_capacity(n);
        for j in 0..n {
            fila.push((7 * (i as i64) + 3 * (j as i64)) % 17);
        }
        a.push(fila);
    }
    a
}

/// Subprograma: construye B[i][j] = (5i + 11j + 2) mod 13.
fn generar_b(n: usize) -> Vec<Vec<i64>> {
    let mut b = Vec::with_capacity(n);
    for i in 0..n {
        let mut fila = Vec::with_capacity(n);
        for j in 0..n {
            fila.push((5 * (i as i64) + 11 * (j as i64) + 2) % 13);
        }
        b.push(fila);
    }
    b
}

/// Subprograma: producto matricial con triple bucle (O(n^3)).
fn multiplicar(a: &[Vec<i64>], b: &[Vec<i64>], n: usize) -> Vec<Vec<i64>> {
    let mut c = vec![vec![0_i64; n]; n];
    for i in 0..n {
        for j in 0..n {
            let mut acumulado: i64 = 0;
            for k in 0..n {
                acumulado += a[i][k] * b[k][j];
            }
            c[i][j] = acumulado;
        }
    }
    c
}

/// Subprograma: suma, traza y cantidad de elementos pares (usa condicional).
fn resumir(c: &[Vec<i64>], n: usize) -> (i64, i64, i64) {
    let mut suma: i64 = 0;
    let mut traza: i64 = 0;
    let mut pares: i64 = 0;
    for i in 0..n {
        for j in 0..n {
            let valor = c[i][j];
            suma += valor;
            if i == j {
                traza += valor;
            }
            if valor % 2 == 0 {
                pares += 1;
            }
        }
    }
    (suma, traza, pares)
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let n: usize = if args.len() > 1 {
        args[1].parse().expect("N debe ser un entero no negativo")
    } else {
        500
    };

    let inicio = Instant::now();
    let a = generar_a(n);
    let b = generar_b(n);
    let c = multiplicar(&a, &b, n);
    let (suma, traza, pares) = resumir(&c, n);
    let tiempo_ms = inicio.elapsed().as_secs_f64() * 1000.0;

    println!("N={n} suma={suma} traza={traza} pares={pares}");
    eprintln!("tiempo_interno_ms={tiempo_ms:.3}");
}
