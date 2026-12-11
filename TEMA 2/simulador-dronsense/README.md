# DronSense

Simulador didáctico para el DSL de misiones de drones DronSense, del grupo Sintaxis. La interfaz interpreta los programas de ejemplo dentro de una escena Three.js con vuelo, sensores, viento y obstáculos simulados. No controla hardware ni una aeronave real.

## Requisitos

- Node.js compatible con Vite 8 (20.19+ o 22.12+) y npm.
- Navegador con WebGL 2: Chrome, Edge, Firefox o Safari recientes.
- Conexión a internet solo durante `npm install`.

## Instalación y ejecución

Abre una terminal y sitúate en esta carpeta, la que contiene `package.json`. En Windows también puedes entrar desde el explorador, escribir `cmd` en la barra de direcciones y pulsar Enter.

```powershell
npm install
npm run dev
```

La instalación se hace una sola vez. Vite imprime la dirección local (por defecto `http://localhost:5173`); ábrela en el navegador. Si el puerto está ocupado, usa la dirección que muestre la terminal. Para detener el servidor pulsa `Ctrl + C`.

Para validar la compilación y servir la versión de producción:

```powershell
npm run build
npm run preview
```

El `index.html` no se abre con doble clic: el navegador no ejecuta TypeScript y necesita el servidor de Vite.

## Escenarios

- **A · Patrulla.** El dron recorre el circuito urbano de 16 waypoints con calles, casas, almacenes y una torre de 18 m. El techo operativo es 14 m.
- **B · Entrega.** El dron lleva una caja visible por el circuito industrial, la deposita en la plataforma receptora y regresa a base. La cámara sigue al dron durante la maniobra y vuelve a la vista panorámica al terminar.

En ambos escenarios la ruta urbana se elige entre AVENIDA SUR, CORREDOR CENTRAL, ZIGZAG ESTE y AVENIDAS CRUZADAS, sin repetir inmediatamente el mismo plan. El tráfico usa ocho carros con semáforos sincronizados y entrada/salida fuera del mapa.

## Interfaz

- **Botones de misión:** Ejecutar mision, Pausar/Continuar y Restablecer.
- **Visor 3D:** brújula, posición local, escala de ruta y aviso de alerta sobre el escenario.
- **Barra inferior:** altitud, velocidad, waypoint actual, seguimiento del dron (suave o cercano), control del operador y velocidad de simulación (1x, 2x, 10x).
- **01 Programa DronSense:** pestañas A/B, editor del script y Restaurar ejemplo.
- **02 Telemetria:** batería, voltaje de celda, temperatura, proximidad, actitud, GNSS, viento, enlace y estado de la carga.
- **03 Fallas y entorno:** activación manual, generación aleatoria con semilla o guion programado.
- **04 Bitacora:** registro de eventos y, al finalizar la misión, el reporte.

Cada sección del inspector puede plegarse para despejar la vista. Pausar y las velocidades 1x/2x/10x detienen o aceleran el reloj común del vuelo, el tráfico y las fallas.

## Control manual del operador

Durante una misión en ejecución el botón **Tomar control** entrega el mando al operador sin congelar la simulación: el viento, el consumo de batería, los obstáculos y el renderizado siguen avanzando, y solo se suspende la ejecución automática del programa DSL. El dron se mantiene en vuelo estacionario compensando la ráfaga en su posición actual.

Con el control manual activo aparecen dos mandos junto al botón:

- **Regresar a base.** Retorno autónomo por los nodos seguros hasta la plataforma base, aterrizaje controlado, desarme de motores y fin de la misión.
- **Aterrizar aqui.** Descenso vertical en la posición actual hasta tocar suelo y desarme. Si el sitio está bloqueado por una estructura o la grúa, el simulador avisa y el dron permanece en hover.

**Devolver control** reanuda el script DSL desde el punto donde quedó. La bitácora registra cuándo el operador asume el mando, cuándo ordena un retorno o aterrizaje y cuándo devuelve el control. Al finalizar por RTL o aterrizaje se muestra el reporte igual que al completar el programa.

## Reporte final

Al terminar la misión aparece el panel **Reporte final** dentro de la bitácora. Resume tiempo simulado, distancia, energía consumida y batería restante, evasiones intentadas y exitosas, fallas registradas, alertas, rechazos de envelope y estado final del dron.

El botón **Exportar reporte (JSON)** descarga el archivo `reporte-dronsense-semilla-<semilla>.json`. Las alertas del sistema quedan incluidas en el campo `alertas`; los eventos libres de la bitácora solo permanecen en pantalla. Restablecer oculta el reporte hasta la siguiente finalización.

## Fallas y guion

El panel de fallas permite activar diez condiciones: intruso estatico, dron movil no cooperativo, ave en merodeo, grua en operacion, bateria critica, proximidad degradada, GNSS degradado, enlace perdido, sobrecalentamiento y viento fuerte.

- **Manual:** cada casilla activa o desactiva la falla al instante.
- **Aleatorio:** recibe semilla e intervalo medio entre fallas; la semilla fija la secuencia.
- **Guion:** admite líneas como `t=20s viento_fuerte` o `t=45s gnss_degradado duracion=10s`.

## Seguridad de vuelo simulada

El intérprete valida sintaxis y unidades antes de actuar: las primitivas de movimiento exigen metros y las comparaciones rechazan unidades incompatibles. Los edificios son volúmenes sólidos ampliados 0.8 m en horizontal y 0.9 m sobre la cubierta; `mover_a` rechaza destinos y segmentos que los cruzan, y la deriva por viento no entra en ellos.

Ante un obstáculo el dron registra un punto de reincorporación y ejecuta maniobras de evasión con separación mínima. Si la evasión se agota, se mantiene una espera controlada y se alerta. El enlace perdido dispara una contingencia automática a los 10 s; un GNSS inválido suspende la navegación; la batería crítica en el escenario A se fija en 10 % y el retorno a base suma una reserva de 3 %. El consumo de referencia es 22 % por vuelta completa. Los motores solo se desarman al tocar suelo.

## Arquitectura

```text
index.html            Entrada de la aplicación Vite
src/main.ts           Interfaz HMI, scripts de ejemplo y coordinación de eventos
src/dsl.ts            Lexer, parser EBNF, evaluación de expresiones y ejecución cooperativa
src/world.ts          Estado de vuelo, primitivas, sensores y escena Three.js
src/environment.ts    Viento, batería, temperatura y carga del entorno
src/obstacles.ts      Estructuras, obstáculos y rutas del escenario
src/rng.ts            Generador pseudoaleatorio determinista por semilla
src/style.css         Presentación responsive
```

El DSL se ejecuta con un intérprete cooperativo: cada primitiva cede el control al host, que avanza el reloj de simulación y entrega lecturas de telemetría. Las primitivas de movimiento comprueban unidades, techo operativo, estructuras y batería antes de navegar.

## Alcance

Los sensores, la batería, los motores y los actuadores son estados simulados. La ruta, los escenarios y la estimación energética sirven para explicar el DSL, no para calcular una misión aérea operativa. No conectes el programa a un controlador de vuelo real.
