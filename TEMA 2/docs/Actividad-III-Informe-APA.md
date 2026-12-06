# Actividad III. Diseño de un DSL para sistemas ciberfísicos de vuelo y control de drones

## Delimitación del problema

Se diseña una interfaz de supervisión para una aeronave no tripulada simulada que debe cumplir misiones de patrulla y entrega bajo restricciones de proximidad, energía y calidad de sensores. El operador necesita inspeccionar la trayectoria, editar instrucciones de misión y observar la respuesta del vehículo y sus subsistemas. La solución es un lenguaje de dominio específico, AEROL-Sintaxis, y una aplicación de simulación 3D que interpreta sus programas.

El sistema implementado es exclusivamente virtual. No incluye enlace con un *flight controller* físico ni debe emplearse para operar aeronaves reales. El alcance corresponde al diseño léxico, sintáctico y semántico de un DSL, a dos programas de demostración y a su visualización tridimensional, de acuerdo con los requisitos de Actividad III del material de curso (Márquez, 2026).

## Identidad y propósito del DSL

**Nombre:** AEROL-Sintaxis. **Eslogan:** “Misiones aéreas seguras, descritas y verificables”. El nombre vincula el lenguaje con el grupo Sintaxis y el dominio aeronáutico.

AEROL es un lenguaje imperativo de alto nivel para describir secuencias de misión, condiciones de seguridad y ciclos de supervisión. El programa se analiza antes de iniciar la ejecución; las instrucciones de vuelo se traducen en cambios del estado simulado y los eventos quedan registrados en una bitácora.

## Subsistemas modelados

| Subsistema | Variables y comportamiento representados |
| --- | --- |
| Propulsión y actuación | Estado de motores BLDC, armado y desarmado, ascenso, desplazamiento vectorial, estabilización de actitud y aterrizaje controlado. |
| IMU, GNSS y LiDAR | Coordenadas locales `x/y`, altitud `z`, orientación yaw/pitch/roll, velocidad relativa y lectura de altitud. |
| Telemetría energética LiPo | Porcentaje de carga, voltaje estimado por celda y temperatura del paquete; el consumo aumenta con el movimiento. |
| Proximidad | Distancia libre al obstáculo más próximo y dirección de riesgo visualizada entre el dron y el intruso. |
| Carga útil | Compartimento y elemento de carga visible en el dron, acción de liberación y registro de entrega. |

## Especificación léxica

El alfabeto de fuente comprende letras ASCII `A-Z` y `a-z`, dígitos `0-9`, guion bajo, espacios, tabuladores, saltos de línea y los signos `(`, `)`, `,`, `;`, `+`, `-`, `*`, `/`, `=`, `==`, `!=`, `<`, `<=`, `>` y `>=`. Las cadenas se escriben entre comillas dobles y permiten escapar comillas y barra inversa. El comentario comienza con `#` y llega al final de línea. Los saltos de línea y el punto y coma separan instrucciones; la indentación no es significativa.

| Token | Regla y ejemplos |
| --- | --- |
| Identificador | `[A-Za-z_][A-Za-z0-9_]*`; distingue mayúsculas de minúsculas y no puede coincidir con una palabra reservada o primitiva. |
| Entero y decimal | `0`, `18`, `3.5`; punto como separador decimal, sin agrupadores de miles. |
| Magnitud con unidad | `8 m`, `3.5 m`, `2 m_s`, `90 deg`, `18 %`, `3.8 V`, `35 C`. Las unidades reconocidas son `m`, `m_s`, `deg`, `%`, `V` y `C`. |
| Cadena y booleano | `"texto"`, `verdadero`, `falso`. |
| Delimitadores y operadores | Paréntesis, comas, separadores `;`/nueva línea; aritméticos `+ - * /`, relacionales `== != < <= > >=` y lógicos `y o no`. |

Las palabras reservadas de control son `si`, `entonces`, `sino_si`, `sino`, `fin_si`, `mientras`, `hacer`, `fin_mientras`, `repetir`, `repetir_hasta`, `y`, `o`, `no`, `verdadero` y `falso`. Los identificadores son sensibles a mayúsculas y no pueden reutilizar lexemas reservados.

Las primitivas obligatorias, conservadas con sus nombres exactos, son `armar_motores`, `despegar(altitud_m)`, `aterrizar_seguro`, `mover_a(x, y, z)`, `leer_altitud()`, `leer_bateria()`, `distancia_obstaculo()`, `activar_retorno_base()` y `liberar_carga()`. Los argumentos numéricos de movimiento y altitud se expresan en metros; las comparaciones de sensores respetan dimensiones compatibles. Las variables configurables de misión incluyen `altitud_crucero`, `altitud_objetivo`, `bateria_minima_inicio`, `despeje_minimo`, `destino_x`, `destino_y`, `base` y `punto_espera`.

## Estructura sintáctica

La gramática utiliza bloques terminados por lexemas explícitos. El parser implementado respeta precedencia lógica y aritmética; el programa fuente y la definición formal completa se encuentran en `docs/DSL-AEROL.md`.

```ebnf
programa         = { SEP }, [ lista_sentencias ], EOF ;
lista_sentencias = sentencia, { SEP, sentencia }, { SEP } ;
sentencia        = asignacion | llamada | condicional | mientras | repetir ;
asignacion       = ID, "=", expresion ;
llamada          = nombre_llamada, "(", [ argumentos ], ")"
				 | "armar_motores" | "aterrizar_seguro" ;
argumentos       = expresion, { ",", expresion } ;
condicional      = "si", expresion, "entonces", bloque,
				   { "sino_si", expresion, "entonces", bloque },
				   [ "sino", bloque ], "fin_si" ;
mientras         = "mientras", expresion, "hacer", bloque, "fin_mientras" ;
repetir          = "repetir", bloque, "repetir_hasta", expresion ;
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
				 | llamada_expr | "(", expresion, ")" ;
```

`SEP` representa uno o más saltos de línea o punto y coma. `ID`, `NUM`, `UNIT`, `STRING` y `BOOL` son categorías léxicas. `sino_si` es un único lexema. Un error léxico o sintáctico detiene el programa antes de ejecutar acciones de vuelo.

## Interpretación y ejecución

El análisis léxico convierte el texto en tokens, conserva línea y columna y diferencia identificadores de lexemas reservados. El analizador sintáctico verifica la gramática y construye una representación de sentencias y expresiones. El evaluador aplica precedencia, comprueba los tipos y unidades al operar y despacha las primitivas a un modelo de vuelo. Esta separación entre análisis y ejecución sigue la organización convencional de un intérprete (Aho et al., 2006).

El runtime actualiza el estado simulado por pasos. En cada ciclo lee batería, altitud y proximidad, evalúa condiciones y ejecuta la siguiente acción. `mover_a` avanza hacia un objetivo y suspende la navegación si se detecta bloqueo, sensor degradado o distancia inferior al despeje configurado. Los errores en vuelo activan una parada segura hacia el destino predefinido alcanzable más cercano; si ninguno es alcanzable, se mantiene una retención controlada con motores armados. El aterrizaje normal o de contingencia desarma los motores al tocar tierra.

La estimación energética es una heurística de demostración: reserva del 9 % más 0,28 puntos porcentuales por metro de distancia directa al destino. No corresponde a una curva experimental de batería ni pretende certificar una planificación aérea real.

## Programas operativos

### Escenario A. Patrulla, evasión y batería crítica

La misión patrulla los puntos de ruta en un ciclo de control. El intruso aparece en la trayectoria efectiva a 2,9 m de separación libre; el umbral para suspender el avance es 3,5 m. Si la carga baja de 10 %, el programa calcula el consumo por la ruta segura hasta la base usando 22 % por vuelta completa y una reserva de 3 %; si alcanza ejecuta RTL, de lo contrario selecciona el punto clave alcanzable más cercano y, en su ausencia, una zona de emergencia predefinida.

```text
armar_motores
despegar(altitud_crucero)
mision_activa = verdadero

mientras mision_activa hacer
	bateria = leer_bateria()
	distancia = distancia_obstaculo()

	si bateria < 10 % entonces
		registrar_evento("Bateria critica")
		si bateria_alcanza(base) entonces
			activar_retorno_base()
		sino_si existe_punto_clave_alcanzable() entonces
			seleccionar_punto_clave()
			mover_a(punto_clave_x(), punto_clave_y(), punto_clave_z())
			aterrizar_seguro
			registrar_evento("Aterrizaje controlado en punto clave")
		sino_si existe_zona_emergencia_alcanzable() entonces
			seleccionar_zona_emergencia()
			mover_a(zona_emergencia_x(), zona_emergencia_y(), zona_emergencia_z())
			aterrizar_seguro
			registrar_evento("Aterrizaje controlado en zona de emergencia")
		sino
			registrar_evento("No hay destino alcanzable; mantener posicion segura")
			mantener_posicion_segura()
		fin_si
		mision_activa = falso

	sino_si no sensores_validos() entonces
		registrar_evento("Sensor degradado; avance suspendido")
		ir_a_punto_espera_seguro()
		aterrizar_seguro
		desarmar_motores()
		mision_activa = falso

	sino_si distancia < 3.5 m entonces
		registrar_evento("Intruso en trayectoria; iniciar evasion")
		ascenso_compensatorio()
		distancia = distancia_obstaculo()
		si distancia >= 3.5 m y sensores_validos() entonces
			avanzar_al_siguiente_punto()
		sino
			registrar_evento("Evasion insuficiente; dirigirse a punto seguro")
			ir_a_punto_espera_seguro()
			aterrizar_seguro
			desarmar_motores()
			mision_activa = falso
		fin_si

	sino
		avanzar_al_siguiente_punto()
		si ruta_completada() entonces
			activar_retorno_base()
			mision_activa = falso
		fin_si
	fin_si
fin_mientras
```

### Escenario B. Entrega y respuesta a condición adversa

Antes de despegar, la misión exige batería suficiente, despeje mínimo y sensores válidos. Durante la aproximación, una lectura inválida, bloqueo persistente o proximidad bajo el umbral conduce a un punto de espera alcanzable o a la zona segura predefinida. La carga se libera solo con lecturas válidas y despeje adecuado.

```text
entrega_completada = falso

si leer_bateria() >= bateria_minima_inicio y distancia_obstaculo() >= despeje_minimo y sensores_validos() entonces
	armar_motores
	despegar(altitud_objetivo)
	mover_a(destino_x, destino_y, altitud_objetivo)

	mientras no entrega_completada hacer
		si no sensores_validos() entonces
			registrar_evento("Lectura de sensor invalida; cancelar aproximacion")
			ir_a_punto_espera_seguro()
			aterrizar_seguro
			desarmar_motores()
			entrega_completada = verdadero
		sino_si ruta_bloqueada() o condicion_adversa_persistente() o distancia_obstaculo() < despeje_minimo entonces
			registrar_evento("Condicion adversa persistente; plan alternativo")
			si bateria_alcanza(punto_espera) entonces
				ir_a_punto_espera_seguro()
				aterrizar_seguro
			sino
				ir_a_zona_segura()
				aterrizar_seguro
			fin_si
			desarmar_motores()
			entrega_completada = verdadero
		sino_si objetivo_alcanzable() y distancia_obstaculo() >= despeje_minimo entonces
			liberar_carga()
			registrar_evento("Entrega completada")
			activar_retorno_base()
			entrega_completada = verdadero
		sino
			avanzar_al_siguiente_punto()
		fin_si
	fin_mientras
sino
	registrar_evento("Condiciones iniciales insuficientes; vuelo no iniciado")
	desarmar_motores()
fin_si
```

## Simulador 3D e interfaz de supervisión

La aplicación usa Three.js para representar una base, cuatro variantes de circuito aéreo urbano con dieciséis waypoints, cinco puntos de contingencia, una zona de emergencia, calles en cuadrícula con conectores, casas bajas, dos almacenes, una torre de control, un centro receptor, el dron y el intruso. Las variantes se llaman AVENIDA SUR, CORREDOR CENTRAL, ZIGZAG ESTE y AVENIDAS CRUZADAS; al ejecutar o restablecer se evita repetir inmediatamente la misma ruta. La ruta alterna tramos y giros alrededor de las estructuras; los nodos aéreos se conectan visualmente con referencias del terreno. La plataforma de entrega se distingue junto al centro receptor. El techo operativo se fija en 14 m: la ruta de crucero de 8 a 12 m supera las casas de menos de 5 m, mientras la torre de 18 m obliga a bordearla horizontalmente. El RTL vuelve por nodos de ruta en orden inverso; tras entregar, sigue el corredor de aproximación en sentido inverso antes de enlazar el circuito. Las coordenadas de la misión se expresan en metros: `x/y` son el plano horizontal y `z` es la altitud. La trayectoria y los vectores de proximidad hacen visible la relación entre estado físico y decisión del programa (Three.js, s. f.; Khronos Group, 2021).

En el escenario B, el dron inicia con una caja de envío sujeta bajo el chasis. La orden existente `liberar_carga()` comprueba el despeje y la proximidad, realiza un descenso controlado sobre la plataforma, desacopla la malla y la deja apoyada en el suelo antes del retorno. El reinicio elimina la caja depositada y vuelve a acoplar la carga original, evitando duplicados.

El tráfico secundario usa ocho carros simples, semáforos sincronizados por eje y una salida/entrada fuera del límite visible de la ciudad. Mantienen distancia, esperan en rojo y circulan por carriles. Los controles 1x, 2x y 10x escalan el reloj común de vuelo y tráfico, mientras Pausar los congela sin cambiar la batería ni la posición. La vista 3D ocupa el área principal. El editor/ejecutor DSL, la telemetría, la bitácora y el panel de fallas son secciones plegables. La opción general **Seguimiento del dron** permite activarlo o desactivarlo y seleccionar cámara suave o cercana. Durante el seguimiento, la cámara y el objetivo de `OrbitControls` reciben el mismo delta de desplazamiento del dron; el usuario puede rotar, inclinar y acercar/alejar sin que el control vuelva a imponer un offset por cuadro. El modelo reporta estado de motores, batería, voltaje, temperatura, altitud, coordenadas, orientación, velocidad, proximidad y estado de carga.

## Inyecciones de fallas y respuesta

| Falla | Causa | Representación en 3D/HMI | Comportamiento esperado |
| --- | --- | --- | --- |
| Intruso en trayectoria, escenario A | Activación de la inyección durante la patrulla. | Segundo dron colocado sobre la trayectoria real a 2,9 m libres; línea/vector de riesgo y lectura de distancia. | Suspender avance bajo 3,5 m, ascender 3,4 m como maniobra compensatoria y reevaluar; si persiste el riesgo, dirigirse a un punto seguro y aterrizar. |
| Batería crítica, escenario A | Inyección de carga al 9 % o consumo de misión que cruza el umbral del 10 %. | Porcentaje, voltaje y temperatura actualizados; alerta y contingencia reflejada en bitácora. | Calcular consumo real hasta la base por nodos de ruta con 22 % por vuelta y 3 % de reserva; si alcanza, RTL; si no, punto clave alcanzable más cercano o zona segura predefinida. Desarmar tras tocar tierra. |
| Bloqueo/condición adversa, escenario B | Inyección de ruta bloqueada o margen energético insuficiente persistente. | Navegación suspendida, waypoint/segmento en contingencia y estado operacional visible. | Regresar a punto de espera alcanzable o aterrizar en zona segura predefinida; registrar y desarmar tras aterrizar. |
| Degradación del sensor de proximidad (falla adicional única) | Inyección de lectura obsoleta/no válida del sensor. | Indicador de proximidad no confiable y vector de riesgo en alerta; se conserva última lectura para telemetría. | Tratar como inseguro, suspender avance y bloquear liberación de carga; dirigirse a punto seguro alcanzable o a la zona predefinida y aterrizar. |

La base, los puntos clave y la zona de emergencia son parte fija de la escena. El planificador no inventa un lugar de aterrizaje arbitrario. Si la batería no permite alcanzar ningún destino predefinido, el simulador mantiene el dron en retención con motores armados y emite una alerta; desarmarlos en vuelo no se considera una respuesta segura.

## Verificación y alcance

El proyecto compila con `npm run build`. En pruebas de navegador, el escenario A reportó 2,9 m para el intruso, suspendió el avance y elevó el dron antes de reanudar la patrulla. La inyección de batería crítica activó el retorno, completó el aterrizaje en la base y dejó el dron en estado de espera. En el escenario B, el bloqueo activó el plan alternativo, llevó el dron al punto de espera y terminó con los motores asegurados. Las muestras del canvas WebGL fueron no transparentes y de distintos colores a 1280 × 800 y 390 × 844 píxeles.

La simulación física y el cálculo de alcance son didácticos: no modelan aerodinámica, turbulencia, dinámica real de BLDC, degradación electroquímica de LiPo ni certificación de seguridad. Las lecturas GNSS/IMU/LiDAR son variables del entorno virtual. La ejecución no puede transferirse a una aeronave real.

## Referencias

Aho, A. V., Lam, M. S., Sethi, R., & Ullman, J. D. (2006). *Compilers: Principles, techniques, and tools* (2nd ed.). Pearson.

Khronos Group. (2021). *WebGL 2.0 specification*. https://registry.khronos.org/webgl/specs/latest/2.0/

Márquez, F. (2026). *Tema 2 (Los lenguajes de programación)* [Material de curso]. Coordinación de Ingeniería en Informática, Universidad Nacional Experimental de Guayana.

Three.js. (s. f.). *Three.js documentation*. https://threejs.org/docs/