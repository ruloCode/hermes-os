# Ajustes en una ventana: uso, conectores y crear agente

Fecha: 2026-12-22 · Estado: **diseño aprobado; fases 1 (ventana y Uso) y 2 (conectores que ya existen) implementadas, 3 y 4 pendientes**
Pantallas: tablero de Matiz `hermes-v7-ajustes-uso-y-conectores`

## Why
- El uso del plan solo se ve en la Oficina y el gasto en `/gasto`: dos sitios, ninguno en la interfaz nueva.
- Un conector puede estar caído sin que se note. El permiso de Google Calendar está vencido y el log acumula 126.107 intentos fallidos, porque se reintenta en cada consulta.
- Crear un agente exige editar `~/.hermes-os/frentes.json` a mano.

## What Changes
- Una ventana de Ajustes sobre la conversación, con cuatro secciones: General, Agentes, Conectores y Uso. Reemplaza el menú de los tres puntos.
- **Uso**: semana y sesión del plan, y en qué se fue, por agente, tarea o modelo.
- **Conectores**: primero lo que necesita al dueño, luego lo conectado y lo disponible. Cada uno dice si funciona, quién lo usa y qué puede hacer.
- **Agente nuevo**: nombre, figura y proyectos.

## No incluye
- Créditos ni pagos: el plan se administra en la cuenta de Claude.
- Un catálogo de cientos de apps. Solo aparece lo que Hermes sabe usar.
- Guardar contraseñas del dueño.

## Preguntas
- P-1. Qué apps nuevas primero.
- P-2. Uso en dólares o solo porcentajes: por ahora solo porcentajes; los dólares siguen en `/gasto`.
- P-3. Si un conector nuevo nace apagado para los agentes de cliente (recomendado).
