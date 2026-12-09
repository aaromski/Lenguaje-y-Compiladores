# Benchmark Tema 2 - Multiplicación de matrices enteras (versión R).
#
# Calcula C = A x B con tres bucles anidados explícitos (NO se usa %*%,
# que delegaría el trabajo a BLAS en C/Fortran y no mediría el intérprete).
#
# Datos deterministas (índices desde 0, por eso se resta 1 a los índices de R):
#   A[i][j] = (7*i + 3*j) mod 17
#   B[i][j] = (5*i + 11*j + 2) mod 13
#
# Salida (stdout, idéntica en R, Python, Rust y Mojo):
#   N=<n> suma=<suma de C> traza=<traza de C> pares=<cantidad de elementos pares de C>
# El tiempo interno se imprime por stderr.
#
# Uso:  Rscript matmul.R [N]      (N por defecto = 500)

generar_a <- function(n) {
  a <- matrix(0, nrow = n, ncol = n)
  for (i in 1:n) {
    for (j in 1:n) {
      a[i, j] <- (7 * (i - 1) + 3 * (j - 1)) %% 17
    }
  }
  a
}

generar_b <- function(n) {
  b <- matrix(0, nrow = n, ncol = n)
  for (i in 1:n) {
    for (j in 1:n) {
      b[i, j] <- (5 * (i - 1) + 11 * (j - 1) + 2) %% 13
    }
  }
  b
}

multiplicar <- function(a, b, n) {
  c <- matrix(0, nrow = n, ncol = n)
  for (i in 1:n) {
    for (j in 1:n) {
      acumulado <- 0
      for (k in 1:n) {
        acumulado <- acumulado + a[i, k] * b[k, j]
      }
      c[i, j] <- acumulado
    }
  }
  c
}

resumir <- function(c, n) {
  suma <- 0
  traza <- 0
  pares <- 0
  for (i in 1:n) {
    for (j in 1:n) {
      valor <- c[i, j]
      suma <- suma + valor
      if (i == j) {
        traza <- traza + valor
      }
      if (valor %% 2 == 0) {
        pares <- pares + 1
      }
    }
  }
  c(suma, traza, pares)
}

args <- commandArgs(trailingOnly = TRUE)
n <- if (length(args) >= 1) as.integer(args[1]) else 500L

inicio <- proc.time()[["elapsed"]]
a <- generar_a(n)
b <- generar_b(n)
c <- multiplicar(a, b, n)
r <- resumir(c, n)
fin <- proc.time()[["elapsed"]]

cat(sprintf("N=%d suma=%.0f traza=%.0f pares=%.0f\n", n, r[1], r[2], r[3]))
cat(sprintf("tiempo_interno_ms=%.3f\n", (fin - inicio) * 1000), file = stderr())
