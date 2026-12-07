# AEROL-Sintaxis: especificacion del DSL

**Eslogan:** Misiones aereas seguras, descritas y verificables.

Este documento es la fuente de verdad del lenguaje que consumira el simulador. AEROL es un DSL imperativo, de alto nivel y orientado a misiones de drones. Su implementacion es una simulacion, no un controlador de hardware real.

> **Estado de implementacion:** `docs/AEROL.md` describe el comportamiento efectivo del simulador: EBNF vigente, unidades, primitivas por subsistema, parametros de obstaculos y fallas, invariantes de seguridad y reporte exportable. Donde este documento difiera, prevalece `docs/AEROL.md`.

## 1. Dominio y subsistemas

El modelo virtual integra los cinco subsistemas exigidos:

1. **Propulsion y actuacion:** motores BLDC, armado/desarmado, ascenso, desplazamiento, estabilizacion y aterrizaje.
2. **IMU, GNSS y LiDAR:** posicion relativa `x/y/z`, altitud, yaw/pitch/roll y velocidad relativa.
3. **Energia LiPo:** porcentaje, voltaje por celda y temperatura del paquete.
4. **Proximidad:** distancia al obstaculo mas cercano y vector de riesgo.
5. **Carga util:** compartimento de carga, liberacion y telemetria de mision.

El interprete conecta expresiones y comandos con el estado simulado. No permite mandar comandos a un dron fisico.

## 2. Especificacion lexica

### 2.1 Alfabeto y caracteres

El codigo fuente usa letras ASCII `A-Z` y `a-z`, digitos `0-9`, guion bajo `_`, espacios, tabuladores y saltos de linea. Los signos validos son `(` `)` `,` `;` `+` `-` `*` `/` `=` `==` `!=` `<` `<=` `>` `>=`. Las cadenas se delimitan con comillas dobles y no admiten saltos de linea. Un comentario comienza con `#` y termina al final de esa linea.

El salto de linea y `;` separan instrucciones. Los espacios y tabuladores no separan instrucciones; la indentacion es decorativa. Las palabras de cierre delimitan los bloques.

### 2.2 Tokens

| Categoria | Regla o ejemplos |
| --- | --- |
| Identificador | `[A-Za-z_][A-Za-z0-9_]*`; sensible a mayusculas; no puede ser palabra reservada. |
| Entero | `0` o `[1-9][0-9]*`. |
| Decimal | `[0-9]+\.[0-9]+`; punto decimal, sin separadores de miles. |
| Unidad | `m`, `m_s`, `deg`, `%`, `V`, `C`; opcionalmente separada del numero por espacios. |
| Cadena | `"..."`; admite `\\"` y `\\\\` como escapes. |
| Booleano | `verdadero`, `falso`. |
| Delimitador | `(` `)` `,`; separadores `;` y nueva linea. |
| Operador aritmetico | `+` `-` `*` `/`. |
| Operador relacional | `==` `!=` `<` `<=` `>` `>=`. |
| Operador logico | `y` `o` `no`. |

Las unidades se normalizan internamente a SI. `m_s` representa metros por segundo, `deg` grados angulares, `%` porcentaje, `V` voltios y `C` grados Celsius. Los literales de magnitud pura son validos para cantidades sin dimension, indices y valores logicos de configuracion; no se comparan con una cantidad fisica incompatible.

### 2.3 Lexemas reservados

Las palabras de control son `si`, `entonces`, `sino_si`, `sino`, `fin_si`, `mientras`, `hacer`, `fin_mientras`, `repetir`, `repetir_hasta`, `y`, `o`, `no`, `verdadero` y `falso`.

Las primitivas obligatorias son lexemas reservados y se mantienen exactamente como fueron solicitadas: `armar_motores`, `despegar`, `aterrizar_seguro`, `mover_a`, `leer_altitud`, `leer_bateria`, `distancia_obstaculo`, `activar_retorno_base` y `liberar_carga`. Un identificador de usuario no puede reutilizar ninguno de estos nombres.

El runtime inicia cada sesion con variables de mision configurables: `altitud_crucero`, `altitud_objetivo`, `bateria_minima_inicio`, `despeje_minimo`, `destino_x`, `destino_y`, `base` y `punto_espera`. No son lexemas reservados y pueden redefinirse en el programa.

## 3. Gramatica (EBNF)

`SEP` representa uno o mas saltos de linea o punto y coma. `ID`, `NUM`, `UNIT`, `STRING` y `BOOL` son categorias lexicas. La gramatica omite comentarios y espacios, que el lexer descarta.

```ebnf
programa       = { SEP }, [ lista_sentencias ], EOF ;
lista_sentencias = sentencia, { SEP, sentencia }, { SEP } ;
sentencia      = asignacion | llamada | condicional | mientras | repetir ;
asignacion     = ID, "=", expresion ;
llamada        = nombre_llamada, "(", [ argumentos ], ")"
               | "armar_motores"
               | "aterrizar_seguro" ;
argumentos     = expresion, { ",", expresion } ;
nombre_llamada = ID ;

condicional    = "si", expresion, "entonces", bloque,
                 { "sino_si", expresion, "entonces", bloque },
                 [ "sino", bloque ], "fin_si" ;
mientras       = "mientras", expresion, "hacer", bloque, "fin_mientras" ;
repetir        = "repetir", bloque, "repetir_hasta", expresion ;
bloque         = { SEP }, [ lista_sentencias ], { SEP } ;

expresion      = disyuncion ;
disyuncion     = conjuncion, { "o", conjuncion } ;
conjuncion     = negacion, { "y", negacion } ;
negacion       = [ "no" ], comparacion ;
comparacion    = suma, [ op_relacional, suma ] ;
suma           = producto, { ( "+" | "-" ), producto } ;
producto       = unaria, { ( "*" | "/" ), unaria } ;
unaria         = [ "+" | "-" ], primaria ;
primaria       = NUM, [ UNIT ] | STRING | BOOL | ID
               | llamada_expr | "(", expresion, ")" ;
llamada_expr   = nombre_llamada, "(", [ argumentos ], ")" ;
op_relacional  = "==" | "!=" | "<" | "<=" | ">" | ">=" ;
```

Las llamadas que actuan como expresion devuelven un valor; las acciones pueden usarse como sentencias. Un bloque puede estar vacio. `sino_si` se escribe como un solo lexema. Las expresiones siguen precedencia: `no`, multiplicacion/division, suma/resta, comparacion, `y`, `o`.

## 4. Contrato semantico de las primitivas

| Primitiva | Contrato de simulacion |
| --- | --- |
| `armar_motores` | Arma el sistema si las comprobaciones previas de mision permiten el vuelo. |
| `despegar(altitud_m)` | Recibe altitud objetivo en metros; requiere motores armados y asciende de forma controlada. |
| `aterrizar_seguro` | Desciende en la zona de aterrizaje actual/preseleccionada y termina con motores desarmados. |
| `mover_a(x, y, z)` | Acepta coordenadas en metros. Avanza por pasos; en navegacion suspende la aproximacion y retorna al DSL si la ruta se bloquea, la proximidad cae bajo `3.5 m` o el sensor se degrada. En misiones de entrega la ultima pierna usa el hover fijo de `10.12 m` porque la liberacion exige esa altitud; `altitud_objetivo` solo guia la aproximacion hasta ese punto. |
| `leer_altitud()` | Devuelve altitud en `m`. |
| `leer_bateria()` | Devuelve carga restante en `%`. |
| `distancia_obstaculo()` | Devuelve la distancia libre al obstaculo mas cercano en `m`. |
| `activar_retorno_base()` | Calcula/ejecuta retorno a la base, aterriza de forma controlada y deja motores desarmados. |
| `liberar_carga()` | Libera una carga habilitada y registra el evento. Se bloquea si la aproximacion no es segura. |
| `desarmar_motores()` | Desarma motores; es idempotente y se puede llamar tras cualquier aterrizaje o abortado. |
| `registrar_evento(texto)` | Anade un evento con tiempo, estado y mensaje a la bitacora. |
| `bateria_alcanza(destino)` | Estima alcance con consumo previsto y reserva de seguridad; devuelve booleano. |
| `existe_punto_clave_alcanzable()` | Indica si hay un punto de contingencia de ruta que puede alcanzarse con reserva. |
| `seleccionar_punto_clave()` | Selecciona el punto alcanzable con menor coste energetico y lo expone como objetivo actual. |
| `punto_clave_x()`, `punto_clave_y()`, `punto_clave_z()` | Devuelven coordenadas en metros del punto seleccionado. |
| `existe_zona_emergencia_alcanzable()` | Comprueba una zona de emergencia predefinida y alcanzable. Nunca elige un lugar arbitrario. |
| `seleccionar_zona_emergencia()` | Selecciona esa zona y expone sus coordenadas. |
| `zona_emergencia_x()`, `zona_emergencia_y()`, `zona_emergencia_z()` | Devuelven coordenadas en metros de la zona seleccionada. |
| `sensores_validos()` | Devuelve falso si una lectura necesaria es invalida, obsoleta o degradada. |
| `ruta_bloqueada()` | Devuelve verdadero si el planificador detecta una ruta sin paso seguro. |
| `condicion_adversa_persistente()` | Devuelve verdadero cuando un bloqueo o margen energetico inseguro persiste mas del intervalo configurado. |
| `objetivo_alcanzable()` | Evalua despeje, estabilidad y margen de energia para la aproximacion. |
| `avanzar_al_siguiente_punto()` | Avanza un paso de control hacia el siguiente waypoint, no completa la ruta de forma atomica. |
| `ruta_completada()` | Indica que se visitaron los waypoints de la mision. |
| `ir_a_punto_espera_seguro()` | Dirige al dron al punto de espera predefinido alcanzable. |
| `ir_a_zona_segura()` | Dirige a la zona segura predefinida alcanzable. |
| `ascenso_compensatorio()` | Ejecuta y espera un paso de ascenso dentro de limites de altura/energia antes de devolver el control al DSL para reevaluar sensores. |
| `mantener_posicion_segura()` | Suspende el avance y mantiene el dron en retencion controlada con motores armados si no hay destino seguro alcanzable; nunca los desarma en el aire. |

`x`, `y`, `z` y `altitud_m` son parametros/identificadores de usuario: no forman parte del conjunto de palabras reservadas. Los argumentos de posicion deben tener unidad `m`; las incompatibilidades se informan antes de aplicar la accion fisica correspondiente.

La estimacion usa una vuelta completa de referencia: consume `22 %` de bateria en esa distancia. Para cada destino calcula porcentaje requerido multiplicando la distancia segura por `22 % / longitud_de_vuelta` y suma una reserva prudente de `3 %`. La inyeccion critica lleva la carga a `9 %`. Es una heuristica didactica de la simulacion, no una curva de descarga validada para vuelo real.

## 5. Evaluacion e interpretacion

1. El lexer transforma texto en tokens, conserva linea/columna para diagnosticos y distingue lexemas reservados de identificadores.
2. El parser verifica la EBNF y construye una representacion ejecutable. Un error de sintaxis detiene el programa antes de modificar el estado de vuelo.
3. La validacion semantica verifica nombres de primitivas, cantidad de argumentos, unidades y tipos booleanos en condiciones.
4. El interprete evalua asignaciones y expresiones con precedencia formal. Cada iteracion de control avanza la fisica simulada un paso, actualiza sensores y vuelve a evaluar el script.
5. Una accion de movimiento no monopoliza la simulacion: los pasos de movimiento se intercalan con lecturas y decisiones de seguridad.
6. La bitacora registra inicio, maniobras, entrega, inyecciones, retorno, aterrizaje, errores y desarmado. Ante un error o reinicio en vuelo, el simulador busca el destino seguro predefinido alcanzable mas cercano y aterriza antes de desarmar. Si ninguno es alcanzable, mantiene posicion con motores armados y alerta.

La lectura invalida se trata como condicion insegura: se suspende el avance, no se libera carga y se intenta el punto de espera/clave alcanzable; si no existe, se usa la zona de emergencia predefinida. El motor de simulacion mantiene un limite de iteraciones y de altura para evitar bucles o ascensos indefinidos.

## 6. Programas de los escenarios

### 6.1 Escenario A: patrulla, obstaculo y bateria critica

La inyeccion coloca el dron intruso directamente sobre la trayectoria efectiva a `2.9 m` de separacion libre (los centros quedan a `3.45 m`, descontando `0.55 m` de radio combinado). El umbral inicial de deteccion es `3.5 m`: el controlador suspende el avance, mantiene la separacion y el script ordena un ascenso compensatorio antes de reevaluar.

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
            registrar_evento("No hay destino seguro alcanzable; mantener posicion segura")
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

La decision energetica se toma antes de continuar la patrulla: retorno a base si la estimacion conserva la reserva; de lo contrario, punto clave alcanzable; en su ausencia, zona de emergencia predefinida. No se permite descender en una posicion arbitraria.

### 6.2 Escenario B: entrega bajo condiciones variables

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
            registrar_evento("Condicion adversa persistente; ejecutar plan alternativo")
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

## 7. Escenario 3D e inyecciones acordadas

Three.js representa la base, dieciseis waypoints aereos distribuidos en cuatro variantes urbanas predefinidas, cinco puntos clave de contingencia, una zona de emergencia, dos almacenes, una torre de control, casas bajas y un centro receptor. Ejecutar o restablecer selecciona una variante distinta a la anterior. El terreno tiene calles en cuadricula y segmentos conectores; los nodos aereos se enlazan con referencias al suelo. El techo operativo esta fijado en `14 m`: el crucero habitual de `8-12 m` sobrepasa casas de menos de `5 m`, mientras que la torre de `18 m` no puede sobrevolarse dentro del limite y se bordea horizontalmente. La ruta de retorno recorre los waypoints inversos; tras la entrega usa el corredor de aproximacion en sentido inverso hasta enlazar la ruta de patrulla. La vista 3D es el area principal; editor y ejecutor DSL, telemetria, bitacora e inyecciones son paneles plegables. El parametro general **Seguimiento del dron** permite activarlo/desactivarlo y configurar modo/suavizado.

Con el seguimiento activo, cada desplazamiento del dron se aplica como el mismo delta a la camara y al objetivo de `OrbitControls`; asi la camara conserva la rotacion y el zoom manuales en vez de volver cada cuadro a un offset fijo.

Las cuatro variantes son `AVENIDA SUR`, `CORREDOR CENTRAL`, `ZIGZAG ESTE` y `AVENIDAS CRUZADAS`; combinan rectas, zigzags, cruces y rodeos sobre calles internas. El entorno incluye ocho carros discretos que entran y salen por los bordes de la red vial, siguen carriles, mantienen separación, se detienen ante rojo y avanzan ante verde/ámbar. Pausa y los multiplicadores `1x/2x/10x` afectan el reloj común de vuelo y tráfico. En el escenario B, una caja de envio con cintas y etiqueta permanece sujeta bajo el dron. `liberar_carga()` ejecuta el descenso final sobre la plataforma, desacopla la malla y la deja apoyada en el suelo antes del retorno a base. El reinicio elimina la copia depositada y reacopla la caja original, sin alterar la sintaxis ni las primitivas del DSL.

| Inyeccion | Causa | Representacion | Respuesta esperada |
| --- | --- | --- | --- |
| Intruso a `2.9 m` en escenario A | Un segundo dron entra y avanza sobre la trayectoria real. | Dron intruso sobre la ruta y medida de separacion que llega a `2.9 m`. | Frenar avance, ascenso/evasion, releer proximidad; ir a un punto seguro si el despeje no se recupera. |
| Bateria critica en A | Consumo de mision cruza el umbral inicial de `10 %` o la inyeccion fija la carga en `9 %`. | Porcentaje/voltaje cambian y se marca la contingencia en la ruta. | Calcular distancia por nodos hasta la base usando `22 %` por vuelta mas `3 %` de reserva; si alcanza, RTL; si no, punto clave alcanzable mas cercano o zona segura. Aterrizar, registrar y desarmar. |
| Bloqueo/condicion adversa en B | Obstaculo o margen energetico bajo persiste mas que el intervalo de tolerancia. | Segmento de ruta bloqueado y estado de energia/alerta visibles. | Ir a punto de espera alcanzable o zona segura, aterrizar, registrar y desarmar. |
| Degradacion del sensor de proximidad (unica falla adicional) | Inyeccion que produce lecturas obsoletas, ruidosas o invalidas. | Indicador de sensor degradado y rango/vector de riesgo marcado como no confiable. | Tratar como inseguro, suspender avance y liberacion; dirigirse a punto seguro o zona predefinida y desarmar tras aterrizar. |

La interfaz debe permitir colapsar cada panel, ejecutar/pausar/reiniciar un escenario y seleccionar las inyecciones acordadas. Las fallas se simulan sobre estados de software; no se conectan a aeronaves reales.

## 8. Decisiones cerradas

- Grupo: **Sintaxis**; nombre del DSL: **AEROL-Sintaxis**.
- Tecnologia 3D: **Three.js** en una aplicacion web ligera.
- Si base y puntos clave no son alcanzables: usar solo una **zona de emergencia predefinida** alcanzable, no un sitio arbitrario.
- Se incluye la degradacion del sensor de proximidad como unica falla adicional.
- El documento academico posterior sera un apartado independiente de **Actividad III**: sin portada, introduccion general, conclusion ni contenido de Actividades I/II o benchmarking. Se conservaran los encabezados tecnicos necesarios de esa actividad y sus referencias APA.