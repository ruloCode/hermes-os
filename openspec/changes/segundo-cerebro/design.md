# Diseño

```
 Teléfono ─┐                      ┌─ notas/ (Markdown + git)  ← verdad del conocimiento
 Web ──────┼─► captura con id ──► ├─ diario/ (JSONL, solo se agrega)
 Voz ──────┘    y recibo          └─ PostgreSQL              ← verdad de lo que se cuenta
                                         │
                 índice de búsqueda ◄────┤ (se puede borrar y rehacer)
                 páginas del curador ◄───┘ (citan su fuente)

 Copias:  Mac mini ◄──red privada──► servidor en Azure ──► Blob cifrado ──► disco externo
```

## La base de hoy
| Qué | Dónde está la verdad | Problema |
|---|---|---|
| Notas y actas | Obsidian en la Mac (32 MB, 425 notas) | completas en un solo disco; 188 también están en el servidor |
| Recuerdos, finanzas, hábitos, tareas, contenido, inglés | Supabase, 30 tablas en uso | bloqueado; 32 archivos del agente dependen de él |
| Conversaciones | archivos del agente, con espejo en Supabase | el índice lee el espejo |
| Notas rápidas del teléfono | un JSON en la Mac | se borran a los 90 días |
| Índice de búsqueda | archivos en la Mac (2.519 documentos, 35 MB) | sano; sus fuentes no |
| En Azure | una máquina (2 núcleos ARM, 8 GB), Blob y Key Vault | la prueba dura 30 días |

## Decisiones
1. **Tres clases de dato, tres casas.** Conocimiento en archivos; cifras en PostgreSQL; índice y páginas derivadas,
   desechables. Un dato tiene una sola verdad. Supabase mezclaba las tres y por eso todo cayó junto.
2. **Primero se guarda, después se piensa.** La captura escribe el texto tal cual, en disco, antes de llamar a un modelo.
   Clasificar puede fallar; guardar no depende de internet, de un modelo ni de la base.
3. **PostgreSQL + PostgREST en contenedores, no administrado.** Cambia la decisión 2 de `nube-propia`. Los mismos dos
   contenedores corren en Azure, en la mini o en otro proveedor, que es lo que se necesita si la prueba termina.
   Se conserva `supabase-js`: cambia la dirección, no las consultas. El riesgo de perder la máquina lo cubren la réplica
   en la mini y el archivo continuo en Blob. SQLite se descartó: obliga a reescribir 32 archivos y 26 migraciones.
4. **Réplica en la mini.** La base de la mini sigue a la de Azure por la red privada. Si Azure se apaga, una orden la
   convierte en principal. Nunca se promueve sola: dos principales es peor que una caída.
5. **Dos zonas.** `personal` vive en los dos lados. `clientes` se queda en la mini: carpetas de notas, juntas, recuerdos y
   tareas de esos proyectos. Lo no clasificado cuenta como `clientes` hasta que el dueño diga otra cosa.
6. **Historial con git.** Cada cambio queda como versión. Si dos equipos tocan la misma nota y no se pueden juntar, se
   guardan las dos y se avisa. La historia no se reescribe.
7. **Copias cifradas en la Mac o el servidor, antes de subir.** Azure guarda bytes que no puede leer. La llave vive en el
   llavero de la Mac y en Key Vault, y el dueño guarda una tercera copia fuera de línea. Sin esa tercera no se da por hecho.
8. **Una copia fuera de Azure.** Blob desaparece con la suscripción. Por eso la mini y el disco externo tienen la suya.
9. **Los hechos tienen fecha y reemplazo.** Un recuerdo guarda desde cuándo vale y qué lo reemplazó; al modelo le llega el
   vigente. En MERIT (arXiv 2609.05441, solo resumen leído), 73 % de los fallos fue usar el dato viejo con el nuevo a la vista.
10. **El curador escribe en su propia carpeta.** Sigue el patrón «LLM wiki» de Karpathy: fuentes intactas, páginas de la IA,
    un índice y un registro. El autor dice que el índice basta hasta unas 100 fuentes; aquí hay 425 notas, así que se combina con
    la búsqueda que ya existe.
11. **Contexto justo a tiempo.** Al modelo le llegan referencias y fragmentos, no archivos completos (guía de contexto de
    Anthropic). Lo estable va primero para aprovechar la caché; lo del turno, al final.
12. **Medir antes de tocar.** Ningún recorte de contexto se queda si baja la calidad en las preguntas de prueba.

## Captura
- Archivo `00 Inbox/AAAA-MM-DD-HHmm-<id>.md` con fecha, origen, zona y texto literal. El `id` lo pone el teléfono: un reintento
  no duplica.
- Se escribe en un archivo temporal, se fuerza a disco y se renombra. Luego, versión en git y aviso al índice.
- Estados que ve el dueño: «en el teléfono» → «guardada» → «con copia». El teléfono no borra la suya antes de «con copia».
- El audio se conserva 90 días por si la transcripción quedó mal. El texto no vence.

## Copias
| Copia | Dónde | Cada cuánto | Se conserva |
|---|---|---|---|
| Notas y diario | mini ↔ servidor (zona `personal`) | menos de 1 minuto | todo el historial |
| Base | réplica en la mini | continua | estado actual |
| Base | archivo continuo en Blob | cada 5 minutos o menos | 14 días, a cualquier minuto |
| Todo, cifrado | Blob | diaria | 7 diarias, 4 semanales, 12 mensuales |
| Sellada, no se puede borrar | Blob, contenedor aparte | semanal | 30 días |
| Todo, cifrado | disco externo | al conectarlo; aviso si pasan 30 días | 6 meses |

Herramientas: `restic` para archivos y `pgBackRest` para la base. Las dos se ensayan contra Blob en la tarea 2.1 antes de decidir.
La copia sellada empieza con la política sin bloquear, que Microsoft reserva para pruebas; se bloquea con el sí del dueño,
porque después nadie puede borrarla antes de tiempo.

## Contexto y gasto
Del 21 al 25 de diciembre: 100 turnos de chat, equivalentes a 22,7 USD a precio de API. Mediana de 40.000 tokens por paso,
percentil 90 de 103.000. El turno más caro escribió 626.000 tokens en caché: una conversación grande y fría, cargada entera.
- **Conversación fría:** si pasó la vida de la caché y pesa más de 60.000 tokens, se retoma desde un resumen con decisiones,
  pendientes y referencias. El original queda completo y se puede buscar.
- **Resultados de herramientas:** tope por resultado; lo demás queda en un archivo que el modelo puede abrir.
- **Memoria por turno:** hasta 6 fragmentos y 3.000 tokens, sin repetir lo que ya está en la conversación.
- **Modelo por tarea:** clasificar y enlazar con el nivel rápido; sintetizar con el equilibrado.
- **Aviso antes de gastar:** si un turno va a cargar más de 200.000 tokens, se pregunta: resumir o seguir.

## Costo
Base, réplica y copias caben en la máquina y el Blob actuales; hay que medir memoria con la base prendida (tarea 3.1).
El curador tiene tope diario y usa la suscripción. Si la prueba de Azure termina y el dueño no paga, todo sigue en la mini, y lo
que se pierde es hablar con los agentes con la mini apagada.

## Riesgos
| Riesgo | Qué se hace |
|---|---|
| La prueba termina hacia el 23 de enero de 2027 (confirmar en el portal) | Ensayo de regreso a la mini antes del 15 de enero; aviso 7 días antes |
| Lo escrito en Supabase desde el 26 de noviembre no se puede leer aún | Exportar el primer día que responda; hasta entonces no se borra ni se cancela nada allá |
| Se pierde la llave de cifrado | Tercera copia fuera de línea y ensayo mensual usando esa copia |
| Un error borra notas y la copia también las borra | Historial de git, copias por fecha y copia sellada |
| El curador inventa o mezcla | Cita obligatoria, carpeta propia, contradicciones como propuesta |
| Una nota trae instrucciones escondidas | Las notas entran como datos; el curador no tiene terminal, red ni apps |
| Miles de notas vuelven lenta la búsqueda | Prueba con 50.000 fragmentos antes de recomendar uso sin límite |

## Fuentes
- https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f
- https://arxiv.org/abs/2609.05441 y https://arxiv.org/abs/2410.10813 (solo los resúmenes)
- https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/avoid-charges-free-account
- https://learn.microsoft.com/en-us/azure/storage/blobs/immutable-storage-overview
- https://pgbackrest.org/user-guide.html
