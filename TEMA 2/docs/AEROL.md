# AEROL-Sintaxis: referencia de implementacion

Este documento describe el lenguaje y el simulador tal como estan implementados en `src/dsl.ts`, `src/world.ts`, `src/environment.ts`, `src/obstacles.ts` y `src/main.ts`. La simulacion es didactica y no controla hardware real. La especificacion linguistica original se conserva en `docs/DSL-AEROL.md`.

## 1. Tipos y unidades

El interprete solo maneja tres tipos de valor en tiempo de ejecucion.

| Tipo | Representacion | Ejemplo |
| --- | --- | --- |
| Cantidad | `{ value: number, unit: string }` | `8 m`, `1.5 m_s`, `45 deg`, `92 %`, `12.4 V`, `31 C`, `4 s` |
| Cadena | Texto entre comillas dobles | `"Zona segura"` |
| Booleano | `verdadero` o `falso` | `enlace_activo()` |

Unidades admitidas: `m`, `m_s` (metros por segundo), `deg`, `%`, `V`, `C` y `s`. Las unidades se verifican al comparar y operar. Suma y resta exigen la misma unidad; `m_s * s` produce `m`; `m / m_s` produce `s`; toda otra combinacion incompatible se rechaza.

## 2. Gramatica (EBNF)

`SEP` es uno o mas saltos de linea o `;`. La indentacion es decorativa.

```ebnf
programa         = { SEP }, [ lista_sentencias ], EOF ;
lista_sentencias = sentencia, { SEP, sentencia }, { SEP } ;
sentencia        = asignacion | llamada | condicional | mientras | repetir
                 | "continuar" | "romper" | procedimiento | ejecucion ;
asignacion       = ID, "=", expresion ;
llamada          = primitiva, [ "(", [ argumentos ], ")" ] ;
argumentos       = expresion, { ",", expresion } ;
condicional      = "si", expresion, "entonces", bloque,
                   { "sino_si", expresion, "entonces", bloque },
                   [ "sino", bloque ], "fin_si" ;
mientras         = "mientras", expresion, "hacer", bloque, "fin_mientras" ;
repetir          = "repetir", bloque, "repetir_hasta", expresion ;
procedimiento    = "procedimiento", ID, bloque, "fin_procedimiento" ;
ejecucion        = "ejecutar", ID ;
bloque           = { SEP }, [ lista_sentencias ], { SEP } ;
expresion        = disyuncion ;
disyuncion       = conjuncion, { "o", conjuncion } ;
conjuncion       = negacion, { "y", negacion } ;
negacion         = [ "no" ], comparacion ;
comparacion      = suma, [ op_relacional, suma ] ;
suma             = producto, { ( "+" | "-" ), producto } ;
producto         = unaria, { ( "*" | "/" ), unaria } ;
unaria           = [ "+" | "-" ], primaria ;
primaria         = NUM, [ UNIT ] | STRING | BOOL | ID
                 | primitiva, "(", [ argumentos ], ")"
                 | "(", expresion, ")" ;
op_relacional    = "==" | "!=" | "<" | "<=" | ">" | ">=" ;
```

Las primitivas de aridad cero pueden escribirse sin parentesis (`armar_motores`, `aterrizar_seguro`, `leer_bateria()`). Las primitivas con argumentos exigen parentesis y aridad exacta. Un procedimiento debe declararse antes de `ejecutar`; no se permite recursion ni anidar procedimientos.

## 3. Analisis estatico

Antes de ejecutar, el analizador rechaza:

- variables no definidas;
- unidades incompatibles entre literales;
- multiplicaciones o divisiones de unidades no soportadas;
- `continuar` o `romper` fuera de un bucle;
- procedimientos no definidos, usados antes de su declaracion o recursivos.

Tambien emite avisos, por ejemplo cuando se arma `armar_motores` sin una ruta de cierre (`aterrizar_seguro`, `retornar_base`, `activar_retorno_base` o `desarmar_motores`).

## 4. Primitivas por subsistema

### 4.1 Propulsion y actuacion

| Primitiva | Aridad | Efecto |
| --- | --- | --- |
| `armar_motores` | 0 | Arma motores si la bateria es al menos 5 % y el viento no supera 10 m/s. |
| `despegar(altitud)` | 1 | Asciende a la altitud en `m`; exige motores armados y respeta el techo de 14 m. |
| `mover_a(x, y, z)` | 3 | Navega a coordenadas en `m`; cada pierna se interrumpe si aparece un obstaculo o una condicion de seguridad. |
| `avanzar_al_siguiente_punto` | 0 | Avanza hacia el siguiente waypoint de la ruta activa. |
| `aterrizar_seguro` | 0 | Desciende a 0.8 m, deja el dron en suelo y desarma motores. |
| `desarmar_motores` | 0 | Desarma motores; es idempotente. |
| `liberar_carga` | 0 | Deposita el paquete solo sobre la plataforma de entrega y a la altitud de hover requerida. |
| `activar_baliza` | 0 | Enciende la baliza de emergencia y registra `ACTUADOR: baliza de emergencia activada`. |
| `capturar_termico` | 0 | Captura una imagen termica solo en vuelo estable: velocidad no mayor a 0.6 m/s e inclinacion no mayor a 8 grados. |

### 4.2 Energia

| Primitiva | Unidad | Lectura |
| --- | --- | --- |
| `leer_bateria` | `%` | Carga restante. |
| `leer_voltaje` | `V` | Voltaje por celda. |
| `leer_temperatura` | `C` | Temperatura del paquete. |

La energia se consume por distancia recorrida y por tiempo en vuelo. La inyeccion `battery` lleva la carga a 9 %. El ultimo recurso se activa a 3 % o menos.

### 4.3 Navegacion y actitud

| Primitiva | Unidad | Lectura |
| --- | --- | --- |
| `leer_altitud` | `m` | Altitud local. |
| `leer_yaw`, `leer_pitch`, `leer_roll` | `deg` | Actitud del dron. |
| `leer_velocidad` | `m_s` | Velocidad horizontal instantanea. |
| `calidad_gnss` | `%` | Calidad de posicion satelital. |
| `sensores_validos` | booleano | Proximidad operativa y GNSS no invalido. |
| `enlace_activo` | booleano | Enlace de telemetria disponible. |

### 4.4 Proximidad y obstaculos

| Primitiva | Unidad | Lectura |
| --- | --- | --- |
| `distancia_obstaculo` | `m` | Distancia libre al obstaculo mas cercano; usa la ultima lectura valida si el sensor esta degradado. |
| `tipo_obstaculo` | cadena | `"ninguno"`, `"dron"`, `"ave"`, `"grua"` o `"desconocido"` si el sensor no es confiable. |
| `riesgo_obstaculo` | `%` | Riesgo normalizado entre la distancia de deteccion y la distancia segura; 0 a 100. |
| `confianza_sensor` | `%` | 100 % normal; 35 % durante 0.5 s tras una lectura perdida. |
| `ascenso_compensatorio` | 0 | Ejecuta la maniobra de evasion disponible y actualiza su resultado. |
| `evasion_completada` | booleano | Indica si la evasion resolvio el conflicto. |
| `ruta_bloqueada` | booleano | Indica que la ruta no tiene paso seguro. |

Parametros de proximidad: deteccion a 6.5 m, separacion segura 3.5 m, ruido gaussiano 0.15 m, cuantizacion 0.05 m, perdida de lectura 1.5 % por muestra y periodo de lectura 0.12 s.

### 4.5 Planificacion y contingencia

| Primitiva | Aridad | Contrato |
| --- | --- | --- |
| `bateria_alcanza(destino)` | 1 | Destinos: `base`, `punto_espera` o el punto clave seleccionado. Compara la carga con la energia estimada de la ruta mas una reserva de 3 %. |
| `existe_punto_clave_alcanzable` | 0 | Hay un punto clave seguro y energeticamente alcanzable. |
| `seleccionar_punto_clave` | 0 | Selecciona el punto clave alcanzable mas cercano. |
| `punto_clave_x`, `punto_clave_y`, `punto_clave_z` | 0 | Coordenadas en `m` del punto seleccionado. |
| `existe_zona_emergencia_alcanzable` | 0 | Hay una zona de emergencia predefinida y alcanzable. |
| `seleccionar_zona_emergencia` | 0 | Selecciona esa zona y expone sus coordenadas. |
| `zona_emergencia_x`, `zona_emergencia_y`, `zona_emergencia_z` | 0 | Coordenadas en `m` de la zona. |
| `ir_a_punto_espera_seguro` | 0 | Navega al punto de espera alcanzable. |
| `ir_a_zona_segura` | 0 | Navega a la zona de emergencia si la reserva alcanza. |
| `mantener_posicion_segura` | 0 | Entra en `RETENCION SEGURA`; en vuelo mantiene motores armados. |
| `activar_retorno_base`, `retornar_base` | 0 | Ejecutan el retorno por la ruta segura y aterrizan en base. |
| `iniciar_nuevo_ciclo` | 0 | Rearma y prepara un nuevo ciclo de entrega. |
| `condicion_adversa_persistente` | 0 | Bateria critica, sensores invalidos u obstaculo real a menos de 3.5 m durante 3 s. |
| `objetivo_alcanzable` | 0 | Confirma que no hay falla de proximidad, que la bateria supera 10 % y, en mision de entrega, que el dron esta sobre la plataforma a la altitud de hover. |
| `registrar_evento(texto)` | 1 | Anade una entrada a la bitacora. |

### 4.6 Autonomia, alertas y espera

| Primitiva | Aridad | Contrato |
| --- | --- | --- |
| `nivel_autonomia` | 0 | Devuelve `MANUAL`, `ASISTIDO`, `SUPERVISADO` o `AUTONOMO`. El valor inicial es `SUPERVISADO`. |
| `solicitar_confirmacion(mensaje, plazo)` | 2 | Plantea una alerta `CRITICA` con boton Confirmar y espera hasta que el operador confirme o venza el plazo en `s`. Devuelve `verdadero` si se confirma. |
| `esperar(tiempo)` | 1 | Suspende el programa el tiempo indicado en `s`, sin bloquear la simulacion. |

Toda accion autonoma relevante registra `ACCION: <accion> | CAUSA: <causa>`. Las alertas se registran como `[ALERTA] <NIVEL>: <mensaje>` y, al resolverse, como `[ALERTA] CONFIRMADA` o `[ALERTA] VENCIDA`.

## 5. Entorno simulado

| Variable | Modelo | Limites |
| --- | --- | --- |
| Viento | Proceso de Ornstein-Uhlenbeck sobre una base de 1.5 m/s y direccion 45 grados; el estado se clasifica en `CALMA`, `MODERADO`, `RACHAS` o `FUERTE`. | Maximo 12 m/s; despegue permitido hasta 10 m/s; deriva lateral 0.25 del vector. |
| GNSS | Calidad 0 a 100; el error de posicion crece cuando baja de 40 % y la navegacion se invalida bajo 15 %. | Error maximo 3 m; recuperacion a 5.33 %/s. |
| Temperatura | Calentamiento por carga, ascenso, evasion y viento; enfriamiento en vuelo o en suelo. | 20 a 60 C; potencia reducida 15 % sobre 50 C; alerta critica sobre 54 C. |
| Bateria | 22 % por vuelta de referencia, reserva de 3 %, consumo de hover 0.03 %/s y factores por viento, temperatura y carga baja. | Critica bajo 10 %; ultimo recurso a 3 %. |
| Voltaje | 3.3 V mas 0.009 V por punto de carga, menos caidas por ascenso, bateria baja y viento fuerte. | Minimo 3 V; la falla de voltaje resta 0.3 V por celda. |

## 6. Obstaculos

| Obstaculo | Tipo reportado | Geometria y movimiento |
| --- | --- | --- |
| Intruso estatico | `dron` | Dron detenido 8 m por delante de la ruta efectiva al activarse; radio 0.8 m. |
| Dron movil no cooperativo | `dron` | Cruce oblicuo de 30 a 90 grados, 2 a 4 m/s, entre 6 y 12 m de altitud; radio 0.8 m. |
| Ave en merodeo | `ave` | Trayectoria irregular; deteccion optica con 70 % de probabilidad, ultrasonido pleno a 4 m; radio 0.25 m. |
| Grua en operacion | `grua` | Mastil de 16 m, brazo a 12.6 m con giro de 0.05 rad/s y carga colgante entre 4 y 10 m; radio de carga 1.1 m. La proyeccion de peligro se evalua a 0 y 2 s. |

`tipo_obstaculo()` devuelve `"desconocido"` cuando hay un obstaculo dentro del rango de deteccion pero la proximidad esta degradada.

## 7. Fallas

Las fallas se activan por panel (`MANUAL`), por agenda aleatoria con semilla (`ALEATORIA`) o por guion (`GUION`). El origen y la duracion quedan en el reporte.

| Falla | Parametro |
| --- | --- |
| `intruder` | Coloca el intruso estatico 8 m por delante. |
| `dron_movil` | Lanza un cruce oblicuo de 2 a 4 m/s. |
| `ave` | Activa el merodeo con deteccion optica del 70 %. |
| `grua_operando` | Habilita el giro del brazo y la carga colgante. |
| `battery` | Reduce la carga a 9 %. |
| `proximity` | Invalida el sensor de proximidad; `sensores_validos()` pasa a falso. |
| `gnss_degradado` | Baja la calidad GNSS de 100 a 20 en 15 s. |
| `enlace_perdido` | Corta el enlace; a los 10 s el runtime ejecuta la contingencia automatica si el DSL no actua. |
| `sobrecalentamiento` | Lleva el paquete a 52 C en 20 s. |
| `caida_voltaje` | Resta 0.3 V por celda. |
| `viento_fuerte` | Lleva el viento a 9 m/s en 10 s. |

La agenda aleatoria usa la semilla indicada, comienza a los 8 s, respeta un intervalo medio configurable (25 s por defecto, minimo 5 s), asigna duraciones de 8 a 18 s, cubre hasta 600 s y registra como maximo 24 entradas. Mas de tres fallas activas genera una alerta `ADVERTENCIA`.

Guion aceptado:

```text
t=20s viento_fuerte duracion=10s
t=35s battery
```

## 8. Invariantes de seguridad

1. Techo operativo de 14 m para despegue, `mover_a` y trayectorias de evasion. Una orden por encima se rechaza, incrementa las violaciones de envelope y queda en la bitacora.
2. Limite de 30000 pasos de ejecucion. Cada sentencia cede un frame; un bucle infinito termina con `Se alcanzo el limite de pasos de seguridad`.
3. `abortSafely` se ejecuta al finalizar un programa o ante un error con el dron en vuelo: elige el sitio seguro alcanzable mas cercano, navega y aterriza. Si no hay sitio alcanzable, entra en `RETENCION SEGURA`.
4. Ultimo recurso: con 3 % o menos de bateria, el dron aterriza en sitio, se desarma y registra `ACCION: aterrizaje de emergencia en sitio`.
5. Retencion segura: unico estado final previsto con motores armados en vuelo. No desarma en el aire.
6. Control manual del operador: pausa el programa, cambia a `MANUAL`, congela el avance y activa hover. Mientras dura, `mover_a` y el despegue rechazan ordenes sobre 14 m o con bateria bajo 10 %. Al devolver el control se restaura el nivel de autonomia y la ejecucion.
7. Confirmaciones: una alerta `CRITICA` con plazo vence automaticamente; el DSL recibe `falso` y decide el plan alternativo. El runtime solo decide por su cuenta en la perdida de enlace. Mientras la contingencia automatica esta activa, las primitivas de navegacion del programa se rechazan con `Contingencia automatica en curso`; si el programa termina, el reporte espera a que la contingencia se resuelva y solo desarma si el dron quedo en suelo.
8. Aterrizaje: `aterrizar_seguro` deja el dron en suelo y desarmado. `capturar_termico` exige vuelo estable. `liberar_carga` exige la plataforma y la altitud de hover.

## 9. Reporte final

Al terminar cada mision, el panel 04 muestra un bloque plegable con tiempo simulado, distancia, energia consumida, evasiones intentadas y exitosas, alertas confirmadas y vencidas, rechazos de envelope, autonomia, actuadores y estado final. Las fallas se listan con origen, inicio, duracion y estado.

El boton `Exportar reporte (JSON)` descarga `reporte-aerol-semilla-<semilla>.json` con esta estructura. Cada falla incluye `falla`, `origen`, `inicio_s`, `duracion_s` y `estado`; cada alerta incluye `nivel`, `mensaje`, `planteada_s`, `resuelta_s` y `resultado` (`CONFIRMADA`, `VENCIDA` o `null` si sigue abierta).

```json
{
  "simulacion": "AEROL-Sintaxis",
  "escenario": "A",
  "fecha": "2026-12-06T16:02:06.985Z",
  "ruta": "ZIGZAG ESTE",
  "semilla": 1,
  "tiempo_simulado_s": 213,
  "distancia_m": 1359,
  "bateria_final_pct": 9,
  "energia_consumida_pct": 91,
  "evasiones_intentadas": 0,
  "evasiones_exitosas": 0,
  "fallas": [],
  "alertas_confirmadas": 0,
  "alertas_vencidas": 0,
  "alertas": [],
  "violaciones_envelope": 0,
  "estado_final": { "modo": "EN ESPERA", "en_vuelo": false, "motores_armados": false },
  "autonomia": "SUPERVISADO",
  "baliza_activa": false,
  "capturas_termicas": 0
}
```

## 10. Verificacion

```bash
npm run build
npm run verify
```

`scripts/verify-dsl.mts` ejecuta 34 comprobaciones de lexer, parser, unidades, analisis estatico, aridad, procedimientos, bucles, limite de pasos, lecturas y actuadores con un host simulado.

La regresion de misiones usa Chrome con depuracion remota y el servidor de Vite activo:

```bash
node scripts/regression-aerol.mjs
```

El script ejecuta los escenarios A y B con semillas 1, 7 y 42, cada falla individual y tres combinaciones de fallas. Verifica que el estado final nunca quede armado en suelo, que los motores armados en vuelo solo aparezcan en `RETENCION SEGURA`, que no haya errores de interprete o de consola y que el reporte mantenga los cuatro paneles. Los resultados se escriben en `.tmp-regression.json` para su revision.
