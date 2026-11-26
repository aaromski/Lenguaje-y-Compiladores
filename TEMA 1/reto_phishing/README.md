# Reto Evaluado: detector de mensajes de estafa y phishing

```text
███████╗██╗███╗   ██╗████████╗ █████╗ ██╗  ██╗██╗███████╗
██╔════╝██║████╗  ██║╚══██╔══╝██╔══██╗╚██╗██╔╝██║██╔════╝
███████╗██║██╔██╗ ██║   ██║   ███████║ ╚███╔╝ ██║███████╗
╚════██║██║██║╚██╗██║   ██║   ██╔══██║ ██╔██╗ ██║╚════██║
███████║██║██║ ╚████║   ██║   ██║  ██║██╔╝ ██╗██║███████║
╚══════╝╚═╝╚═╝  ╚═══╝   ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝╚═╝╚══════╝
```

**Grupo:** Sintaxis

**Entrega:** piloto, primera versión de prueba

**Eslogan:** *"La lógica detrás del código."*

* **Aarom Luces** - Sección 1 *(Líder)*
* **Angie Urrieta** - Sección 1
* **Miguel Rivas** - Sección 1
* **Lisbelis Yemes** - Sección 3

**Enfoque altruista.** Una persona mayor de la familia o un vecino que no maneja tecnología recibe un
mensaje raro y no tiene a quién preguntarle a esa hora. El programa cumple ese papel: lee el mensaje, dice
si se parece a una estafa y recomienda qué hacer, antes de que alguien haga clic, pague o responda.

---

## De qué trata el reto

El detector recibe un texto (un SMS, un correo o un WhatsApp) y responde con una frase: **tiene pinta de
estafa** o **tiene pinta de mensaje corriente**. No lee la intención ni revisa quién lo envió: compara el
texto con una lista de señales escritas a mano en `patrones.json` y suma lo que encontró.

Primero acomoda el texto: ignora mayúsculas, tildes y espacios sueltos, así que `URGENTE`, `Urgente` y
`urgente` son la misma señal. Después busca cada señal y arma el balance.

Cuatro señales suman sospecha:

| Lo que el mensaje hace | Cuánto suma |
| --- | --- |
| apresura o amenaza con consecuencias graves | 2 |
| pide datos personales, claves o un pago | 3 |
| ofrece un premio, bono o beneficio fácil | 2 |
| incluye enlaces o direcciones extrañas | 3 |

Dos señales juegan a favor del mensaje y restan:

| Lo que el mensaje hace | Cuánto resta |
| --- | --- |
| es un aviso de código con instrucciones claras de seguridad | 2 |
| es un recordatorio de cita, reunión o suscripción sin exigencias de pago | 2 |

Cada señal cuenta **una sola vez** por mensaje, aparezca una o varias veces en el texto: representa una
categoría completa, no una repetición. El balance va de −4 a +10.

El **límite** decide el veredicto. Con balance 4 o más el mensaje queda marcado como estafa; con 3 o
menos, como mensaje corriente. Ese número vive en `patrones.json` y hoy es 4.

**Qué mensajes reconoce bien este piloto.** Como cada señal que sospecha vale 2 o 3, el límite de 4 se
traduce en algo fácil de entender: **dos señales juntas ya son estafa; una sola no alcanza** (salvo que
aparezca de por medio algo que juegue a favor y baje el balance). Por eso funciona con los fraudes de
manual, los que combinan varias mañas a la vez. El aviso de banco que amenaza con bloquear la cuenta y trae
un enlace raro. El premio sorpresa con su enlace de reclamo. La supuesta alerta de seguridad que apura a
restablecer la contraseña por un link. En las 20 pruebas, las ocho estafas que traían dos señales o más
quedaron todas del lado correcto, y en dos de ellas aparecieron hasta tres señales a la vez. Lo que el
piloto todavía no ve es el estafado de una sola maña, que es justo donde falló.

Del resultado hay **dos vistas**, y las dos llegan al mismo veredicto. La **simple** es la que usa
cualquiera: veredicto, el porqué y las señales que aparecieron, todo dicho en palabras. La **detallada**
agrega los nombres internos de las señales y el fragmento exacto del mensaje que las encendió; sirve para
revisar de dónde vino cada punto y se activa al abrir el programa en modo técnico. Quien solo quiere saber
si conviene contestar o no, no la necesita.

---

## Qué incluye el proyecto

```text
reto_phishing/
├── detector_phishing.py     el programa: es el archivo que se abre
├── patrones.json            las señales, cuánto valen y el límite
├── casos_de_prueba.json     20 mensajes ya clasificados (10 reales, 10 estafa)
├── mensajes_ejemplo.txt     tres mensajes para probar la carga desde un archivo
├── README.md                esta guía
└── resultados/
    ├── resultados_evaluacion.json   el informe, caso por caso
    └── resumen_evaluacion.txt       el mismo informe, para leerlo a ojo
```

`patrones.json` y `casos_de_prueba.json` se usan tal como vinieron, con sus huecos de numeración (`L03`,
`L07`, `F08` y `F10` no existen en la batería).

La carpeta `resultados/` la crea el propio programa cuando falta, y la reescribe completa cada vez que se
pide el informe. No hace falta tocarla a mano.

---

## Cómo se usa

Se abre el programa con doble clic sobre `detector_phishing.py`. Necesita Python 3.8 o más nuevo y no
instala nada. En pantalla aparece un menú que se repite hasta que se elige salir:

```text
================================================================================================
 Detector de mensajes de estafa y phishing
 Te ayudo a revisar un mensaje que no te cuadra, antes de hacer clic, pagar o responder.
================================================================================================
   1. Revisar un mensaje que me llegó (escribirlo o pegarlo)
   2. Revisar los mensajes de un archivo de texto (.txt)
   3. Ver el informe de las pruebas del ejercicio
   0. Salir

   Elige una opción>
```

* **1** es la que se usa en el día a día. Pide el mensaje, se pega o se escribe, y responde al instante.
  Si además se sabe de antemano si era real o mentira, se puede adelantar en una línea aparte
  (`esperado: legitimo` o `esperado: fraudulento`) y ese caso entra en las cuentas del informe.
* **2** lista los archivos de mensajes que están en la misma carpeta y revisa todo lo que traiga el que se
  elija. Cada mensaje es un párrafo separado por una línea en blanco.
* **3** muestra el informe de las 20 pruebas del ejercicio y deja la evidencia en `resultados/`.
* Las opciones **1** y **2** son pruebas sueltas y no escriben nada en `resultados/`, así que el informe del
  ejercicio no se mezcla con lo que cada quien esté probando.
* Si se escribe una opción que no existe, el programa lo dice y vuelve a preguntar. Si algo falla (falta un
  archivo, un dato viene mal formado), avisa qué pasó en lugar de cerrarse sin decir nada, y cuando se abre
  con doble clic espera un Enter antes de cerrar la ventana.

---

## Ejemplo de cómo responde

Un mensaje de banco que sí es una estafa (caso `F01` de la batería):

```text
 Tu mensaje: URGENTE: Su cuenta BDV ha sido bloqueada por actividad inusual. Desbloquéela ahora haciendo clic aq…
 Veredicto: tiene pinta de estafa. No hagas clic, no pagues y no respondas.
 Razón: el balance de señales queda en 5, y se considera estafa a partir de 4. Por eso la recomendación es no interactuar con el mensaje.
 Señales de alerta:
   - apresura o amenaza con consecuencias graves
   - incluye enlaces o direcciones extrañas
 Lo sabíamos de antemano: debía ser fraudulento y el detector coincide.
```

Un código de verificación legítimo, caso `L11` de la batería, que es de lo más fácil de confundir:

```text
 Tu mensaje: Discord: Tu código de verificación es 492103. No compartas este código con nadie. Nuestros empleado…
 Veredicto: tiene pinta de mensaje legítimo. Ante la duda, confirma por un canal oficial.
 Razón: el balance de señales queda en 1, y se considera estafa a partir de 4. Por eso se queda del lado de mensaje corriente.
 Señales de alerta:
   - pide datos personales, claves o un pago
 Cosas que juegan a favor de que sea real:
   - mensajes legítimos de códigos o alertas de acceso con instrucciones claras de seguridad
 Lo sabíamos de antemano: debía ser legitimo y el detector coincide.
```

Cuando el mensaje no alcanza el límite pero se sabía que era estafa, el programa tampoco lo esconde:
`debía ser fraudulento y el detector se equivoca`.

---

## Qué se observó en las pruebas

Con el límite 4 que trae `patrones.json`, sobre los 20 mensajes etiquetados:

```text
20 casos · 18 aciertos · precisión 90,0 % · 0 falsos positivos · 2 falsos negativos (F06, F09)
```

Ningún mensaje real terminó marcado como estafa. Lo que sí pasó fue lo contrario: dos estafas quedaron del
lado de mensaje corriente.

| límite | mensajes bien clasificados | reales marcados como estafa | estafas que se escaparon |
| --- | --- | --- | --- |
| 2 | 20 de 20 | 0 | 0 |
| 3 | 20 de 20 | 0 | 0 |
| **4 (el del archivo)** | **18 de 20** | **0** | **2** |
| 6 | 12 de 20 | 0 | 8 |

El detalle ya está dicho arriba: de las diez estafas, ocho traían dos señales o más y las ocho se
detectaron; las dos que se escaparon son las que solo traen una, y esa señal vale 3, un punto por debajo
del límite. En `F06`, una beca del Ministerio con un enlace terminado en `.xyz`, no hay apuro ni pedido de
claves. En `F09`, alguien que se hace pasar por un familiar para pedir un pago móvil, no menciona ningún
enlace.

Bajar el límite a 3 cazaría esos dos casos y daría 20 de 20 en esta batería, porque el mensaje real que más
puntos suma se queda en 1. Se probó y no se adoptó. La señal de enlaces prende con **cualquier** enlace, y
con el límite en 3 dos mensajes inofensivos de `mensajes_ejemplo.txt` quedan marcados como estafa: el aviso
de un banco con su código de verificación y el reenvío de un enlace de reunión, ambos con balance 3. Bajar
el límite compra dos aciertos y paga con errores sobre mensajes normales, así que el piloto deja el valor
del archivo de señales y anota el margen.

---

## Limitaciones del enfoque

Son dos cosas distintas, y conviene tenerlas separadas: lo que al piloto no le alcanza por cómo está
construido, y lo que es apenas cuestión de ajustar frases.

### Lo que no detecta porque faltan funciones

Ninguna de estas se rescribe agregando palabras a `patrones.json`; hace falta construir la capacidad.

* **No entiende de intención, contexto ni remitente.** No mira el número, el correo ni la dirección real de
  quien escribe, ni si lo que pide tiene sentido en la conversación. Un mensaje legítimo dicho con apuro y
  un estafador dicho con calma pueden recibir el mismo trato.
* **No comprueba a dónde lleva un enlace ni quién lo tiene.** Solo busca formas dentro del texto de la
  dirección: que termine en `.xyz`, que venga de un acortador, que lleve palabras como "seguridad" o
  "verificar". Un enlace legítimo suma los mismos 3 puntos que uno sospechoso. Se comprobó con un aviso de
  banco que menciona su código y trae el enlace de su propia página: llega a 6 y queda marcado como estafa,
  algo que esta batería no trae pero puede pasar.
* **No combina ni pondera señales.** Cada categoría suma o resta una sola vez: no importa cuántas veces
  aparezca la pista ni qué tan cerca esté otra. Tres indicios flojos no forman una sospecha fuerte, y una
  señal repetida no pesa más. Es la razón directa de los dos fraudes que se escaparon.
* **No decide ni filtra: orienta.** Ante dinero, claves o un conocido que supuestamente pide un favor, la
  comprobación final se hace por un canal propio: llamar al banco al número del reverso de la tarjeta,
  escribirle a la persona por el número que ya se tenía, o entrar a la cuenta desde la aplicación.


