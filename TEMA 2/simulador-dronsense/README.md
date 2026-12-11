# DronSense

Simulador didáctico para el DSL de misiones de drones DronSense, del grupo Sintaxis. La interfaz ejecuta los programas A y B dentro de una escena Three.js; no controla hardware ni una aeronave real.

## Requisitos y ejecución

Requiere Node.js compatible con Vite 8 (Node.js 20.19+ o 22.12+) y npm.

```powershell
cd simulador-dronsense
npm install
npm run dev
```

Para validar la compilación:

```powershell
npm run build
```

Vite imprime la dirección local en la terminal. La aplicación requiere un navegador con WebGL.

## Uso

- Elige **A · Patrulla** o **B · Entrega** y edita el programa en el panel DronSense.
- Pulsa **Ejecutar misión** para analizar y ejecutar el script; **Pausar** y **Restablecer** controlan la sesión.
- En el panel de fallas activa el intruso, batería crítica, bloqueo o degradación del sensor de proximidad.
- Usa **Seguimiento del dron** y el selector suave/cercano para cambiar la cámara.
- Con el seguimiento activo, el dron desplaza la cámara sin bloquear la órbita manual ni el zoom. El encuadre se traslada por deltas y conserva el ángulo elegido.
- Cada sección de herramientas puede plegarse para despejar la vista 3D.
- En el escenario B el dron lleva una caja visible por el circuito industrial, la deposita en la plataforma receptora y regresa; al finalizar, la cámara vuelve a la vista panorámica. **Restablecer** retira la caja del suelo y la reacopla.
- El simulador elige entre AVENIDA SUR, CORREDOR CENTRAL, ZIGZAG ESTE y AVENIDAS CRUZADAS sin repetir inmediatamente el mismo plan. El tráfico usa ocho carros, semáforos sincronizados y entrada/salida fuera del mapa. Pausa y 1x/2x/10x controlan el reloj común.

La inyección de batería fija el estado en 9 %. En el escenario A, el umbral crítico es 10 %. El consumo es predecible: 22 % por una vuelta completa de referencia. El retorno a base se calcula siguiendo los nodos seguros y se suma una reserva de 3 %.

La ruta urbana contiene 16 waypoints, calles, casas bajas, almacenes y una torre de 18 m. El techo operativo es 14 m; los objetivos por encima se rechazan. Los edificios son volúmenes sólidos ampliados 0.8 m en horizontal y 0.9 m sobre la cubierta: `mover_a` rechaza destinos y segmentos que los cruzan, la deriva por viento no entra en ellos y el retorno sigue nodos inversos seguros en lugar de cortar por las estructuras.

## Arquitectura

```text
simulador-dronsense/index.html        Entrada de la aplicación Vite
simulador-dronsense/src/main.ts       Interfaz HMI, scripts de ejemplo y coordinación de eventos
simulador-dronsense/src/dsl.ts        Lexer, parser EBNF, evaluación de expresiones y ejecución cooperativa
simulador-dronsense/src/world.ts      Estado de vuelo, primitivas, sensores y escena Three.js
simulador-dronsense/src/style.css     Presentación responsive

scripts/verify-dsl.mts                Verificación del intérprete (npm run verify)
scripts/regression-dronsense.mjs      Regresión end-to-end por CDP

docs/DSL-DronSense.md                 Especificación formal del DSL y fuente de verdad
docs/Actividad-III-Informe-APA.md     Sección académica independiente de Actividad III
```

El intérprete valida sintaxis antes de ejecutar. Las primitivas de movimiento exigen metros; las expresiones comprueban unidades compatibles. El control de seguridad detiene la navegación al detectar bloqueo, lectura degradada o proximidad bajo el umbral. Ante error o reinicio en vuelo, se busca un destino seguro predefinido alcanzable; no se desarman motores hasta aterrizar. Si ningún destino es alcanzable, se mantiene una retención controlada y se alerta.

## Alcance

Los sensores, batería, motores y actuadores son estados simulados. La ruta, el escenario y la estimación energética sirven para explicar el DSL, no para calcular una misión aérea operativa. No conectes el programa a un controlador de vuelo real.
