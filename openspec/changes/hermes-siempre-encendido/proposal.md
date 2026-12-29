# Hermes siempre encendido

Estado: **borrador**, por aprobar. Continúa `nube-propia`, que ya dejó un servidor y tareas de código en la nube.

## Por qué
El dueño quiere salir de casa y poder pedirles cosas a sus agentes siempre. Hoy no se puede garantizar: Hermes vive en
una Mac que no vuelve sola tras un corte de luz (disco cifrado, arranque manual) y el teléfono entra con una sesión de
Supabase, que ya se bloqueó una vez por cuota.

## Qué cambia
- La conversación con los agentes vive en el servidor de la nube y usa la suscripción del dueño con el SDK de Claude.
- El teléfono entra al servidor directamente, sin pasar por la casa ni por Supabase.
- La Mac pasa a ser «manos»: ejecuta lo que solo ella puede (luces, TV, apps, archivos sin subir) cuando está prendida.
- Las aprobaciones y los resultados llegan al teléfono.
- Si la nube falla o se acaba la prueba, Hermes vuelve a la Mac sin perder conversaciones.

## Qué no entra
- Finanzas, hábitos, inglés y tareas: dependen de la base de datos (`nube-propia`, fase 2).
- Juntas en vivo, voz y modelos de respaldo.
- Repos, notas o herramientas de clientes sin su autorización. Datos de pacientes, nunca.

## Cómo se sabe que quedó
Con la Mac apagada de verdad y el teléfono con datos móviles, el dueño le escribe a un agente, este responde usando sus
notas, hace un cambio de código y entrega una rama. Al prender la Mac, ve la misma conversación completa.
