# Diseño

```
 Teléfono ──(red privada)──► Servidor en la nube
 Web en la Mac ────────────►   ├─ Hermes: agentes, conversaciones, notas, cola
                               ├─ Contenedor por tarea de código ──► rama en GitHub
 Mac «manos» ──se conecta──►   └─ Copia diaria cifrada ──► Mac
```

## Lo que se midió (2026-12-24)
- El chat por agente guarda en archivos (`.data`, 1,3 MB; `~/.hermes-os/frentes*.json`). Supabase solo recibe una copia de
  las conversaciones, así que el chat puede mudarse antes que la base de datos.
- Las notas pesan 32 MB en 498 archivos. El índice de memoria, 33 MB, y se puede reconstruir.
- 20 archivos del agente llaman funciones de Mac (abrir apps, TV, luces, audio, avisos). Tienen que poder faltar.
- El teléfono entra y renueva su sesión contra Supabase (`Auth.kt`) y el agente la valida allá (`auth.ts`).
- El agente ocupa unos 230 MB en reposo. En 8 GB caben Hermes y una tarea de código a la vez.

## Decisiones
1. **Un solo dueño de la conversación.** La nube escribe; la Mac tiene copia de lectura. Un registro en el buzón dice quién
   está a cargo y solo cambia con una orden explícita. Dos agentes escribiendo a la vez es peor que uno caído.
2. **Entrada por Tailscale.** El servidor sigue sin puertos abiertos y solo lo ven los aparatos del dueño, con dirección fija.
   Alternativa descartada por ahora: publicar HTTPS, que expone a internet un agente con mucho permiso.
3. **Aparatos vinculados, no cuentas.** Hay un solo usuario: cada aparato se vincula con un código de un solo uso y recibe su
   propia llave, que se puede quitar. El servidor guarda solo su huella. Reemplaza la decisión 4 de `nube-propia`.
4. **El chat no toca código.** En la nube, el agente conversa, lee notas y lee repos, sin terminal. Para cambiar algo crea una
   tarea, que corre en el contenedor aislado que ya existe y sin las llaves de Hermes.
5. **Ramas, nunca `main`.** Al terminar, un proceso aparte del contenedor sube una rama `hermes/<tarea>`. La llave sirve
   para un solo repo y `main` queda protegida en GitHub, porque esas llaves no se pueden limitar por rama.
6. **Notas por git privado en el servidor**, por la misma red privada, sin terceros. La Mac sube y baja cada pocos minutos.
   Si las dos partes cambian la misma nota, se guardan las dos versiones y se avisa.
7. **Las manos llaman, no reciben.** La Mac abre la conexión y ofrece una lista cerrada de acciones, como ya hace el
   teléfono. Una orden vencida no se ejecuta tarde.
8. **Clientes aparte.** Solo se copian las carpetas y agentes de una lista. Los demás agentes siguen en la Mac y, si está
   apagada, la aplicación lo dice.

## Suscripción de Claude
La clave de `claude setup-token` dura un año y gasta el cupo normal del plan. La documentación de Anthropic contempla el uso
individual del SDK, pero no trata expresamente un servidor propio. Regla: un solo usuario, el dueño. Para terceros, llave de API.
Cuando el cupo se agota, el mensaje queda en cola y se dice cuándo vuelve.

## Riesgos
| Riesgo | Qué se hace |
|---|---|
| La prueba gratis de Azure termina (30 días o el crédito) y todo se apaga | Aviso 7 días antes; regreso a la Mac probado; decidir pago o mudanza |
| Alguien roba el teléfono | Quitar ese aparato desde la Mac; bloqueo con huella para aprobar |
| Una nota o página trae instrucciones ocultas | Sin terminal en el chat; aprobación para todo lo que sale; tarea aislada |
| La clave de Claude entra al contenedor de tareas | Solo repos de confianza; se puede revocar |
| Android cierra la red privada | VPN siempre activa; la app dice por dónde está conectada |
| Falla la nube completa | Claude Duet y Claude Code en la web, que no dependen de Hermes |
