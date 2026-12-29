# Diseño

## Decisiones
1. **Una máquina virtual con Docker Compose, no diez servicios.** Precio fijo, un solo archivo describe
   todo y se puede mudar a otro proveedor. Servicios por consumo (Container Apps Jobs) solo si una
   máquina se queda corta.
2. **PostgreSQL administrado aparte de la máquina.** Perder la máquina no pierde los datos.
3. **PostgREST delante de PostgreSQL.** El agente hace cientos de llamadas con `supabase-js`
   (`from`/`rpc`) y no usa storage ni realtime de Supabase. PostgREST habla ese mismo protocolo: se cambia
   la dirección, no las consultas. Reescribirlas queda para después, módulo por módulo.
4. **Login propio (Better Auth).** Lo usan el teléfono y la verificación de `auth.ts`.
5. **Cero entradas desde internet.** La prueba se administra con `az vm run-command`; Tailscale, cuando entre Hermes.
6. **Un contenedor por tarea de código**, sin acceso a la base ni a las llaves de Hermes. Recibe un permiso
   de GitHub de corta vida, solo para ese repo. Nunca sube a la rama principal.
7. **Las manos se conectan hacia afuera.** Si la Mac está apagada, su orden espera y se dice que espera.
8. **Un solo escritor por dato.** Durante el corte, el agente de la Mac no corre tareas programadas.

## Modelos, en orden
1. Claude con la suscripción del dueño (`claude setup-token`, uso personal; nunca para otros usuarios).
2. Claude por API, con tope mensual.
3. Modelo abierto cobrado por tokens.
4. Modelo pequeño dentro de la máquina, sin GPU: chat básico, resúmenes, clasificar. No programa.

Claude Code no da soporte a modelos que no sean Claude a través de un gateway. El respaldo necesita su propio
bucle de herramientas: se amplía el que ya existe en `local-llm/`, y para código se evalúa OpenCode.
El cambio de nivel siempre se muestra; nunca se degrada en silencio.

## Precios de lista (East US 2, diciembre de 2026, 730 h)
| Pieza | USD/mes |
|---|---|
| Máquina B2as v2 (2 núcleos, 8 GB) | 55 |
| Disco SSD de 128 GB | 10 |
| IP fija | 4 |
| PostgreSQL B1ms | 0 los primeros 12 meses; luego 12 más almacenamiento |
| GPU T4 (opcional) | 0,53 por hora; 384 si no se apaga |

## Riesgos
- **Supabase bloqueado:** no se puede exportar por API hasta que vuelva. La última copia es de noviembre.
- **Pasar a pago por uso quita el límite de gasto.** Se compensa con precio fijo, avisos y sin servicios por consumo.
- **8 GB alcanzan para una o dos tareas a la vez.** Medir antes de crecer.
- **La credencial de Claude vive en un servidor:** disco cifrado, solo el servicio la lee, se puede revocar.
- **Notas de Obsidian con dos escritores:** un solo dueño y sincronización por git.
