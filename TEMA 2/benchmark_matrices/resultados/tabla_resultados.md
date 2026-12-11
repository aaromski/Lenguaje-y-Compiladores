# Tabla comparativa de benchmarking

**Condiciones de prueba**

- CPU: 11th Gen Intel(R) Core(TM) i5-1145G7 @ 2.60GHz
- Núcleos (físicos/lógicos): 4/8
- RAM total (GB): 7.5
- Sistema operativo: Linux 6.18.33.2-microsoft-standard-WSL2 (#1 SMP PREEMPT_DYNAMIC Thu Jun 18 21:54:43 UTC 2026)
- Python: 3.14.11
- Algoritmo: multiplicación de matrices enteras N×N, N=500
- Corridas: 5 (+1 de calentamiento descartada)
- Lenguajes con salida válida: 4 de 4
- Salidas idénticas entre lenguajes y con la referencia: sí

| Lenguaje | Paradigma dominante | Mecanismo de ejecución y compilación | Tiempo de ejecución promedio (ms) | Consumo de memoria pico (MB) | Desv. est. (ms) | Estado |
|---|---|---|---|---|---|---|
| R | Funcional, vectorizado (se usan bucles imperativos) | Interpretado / Bytecode VM (GNU R) | 9989.3 | 92.7 | 885.1 | ok |
| Python | Multiparadigma (OO, imperativo, funcional) | Interpretado (CPython / VM) | 8473.5 | 23.4 | 731.0 | ok |
| Rust | Multiparadigma (funcional, imperativo) | Compilación nativa (LLVM) | 185.8 | 8.1 | 17.8 | ok |
| Mojo | Multiparadigma | Compilación nativa / MLIR + LLVM (CPU / GPU) | 1617.7 | 16.6 | 301.6 | ok |
