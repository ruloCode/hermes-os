# Nube: tareas en el servidor propio

Vista `/nube` (menú de la cuadrícula o `/nube` en ⌘K): si el servidor está vivo, pedirle un cambio y ver paso a paso qué
hizo. Plan completo: `openspec/changes/nube-propia/`. Diagrama: `docs/nube-propia.html`.

## Cómo viaja un pedido
1. Hermes escribe `pedidos/<id>.json` en un buzón privado de Azure Storage (`apps/agent/src/nube/`).
2. El servidor lo recoge (`infra/nube/tarea/hermes-nube.py`, hasta 3 a la vez: `HERMES_TAREAS_A_LA_VEZ`), corre `hermes-tarea` en un contenedor
   desechable y publica `tareas/<id>.json` con los pasos, el resumen y el parche.
3. `latido.json` dice que está vivo: sin noticias por 60 s, la vista lo da por caído.

Nadie se conecta al servidor: no tiene entradas.

## Una tarea es una conversación
- `POST /nube/tareas/:id/seguir` (o `sigue` en la tool `cloud_task`) pide otra vuelta. Cada vuelta es una tarea nueva con `sigue`
  (la anterior) y `hilo` (la primera); `hilosDeNube` las junta. Siempre sigue desde la última, y no con una corriendo.
- El servidor vuelve al mismo commit base, pone el parche que había y retoma la sesión de Claude (`tareas/<hilo>/sesion`). El
  parche es siempre el total. Repo, rama e hilo salen de la tarea anterior, nunca del pedido.
- Todas las vueltas comparten la rama `hermes/<hilo>` y el pull request: entregar otra vez lo actualiza.
- **Comprobación:** `comprobar` de cada repo en `nube.json` corre al final si hubo cambios, sin la clave de Claude. Si falla, el
  agente tiene una oportunidad de arreglarlo; el resultado se muestra tal cual y no bloquea la entrega.
- Las reglas de `AGENTS.md` se le pasan al agente si el repo no tiene `CLAUDE.md`. Si piden aprobación, se detiene y la pide.
- Caché de dependencias por repo en `/srv/hermes/cache`, nunca compartida entre repos.

## Entregar en GitHub
- Solo con el clic del dueño en la vista Nube («Crear pull request»), que muestra y deja corregir título y descripción. Ninguna
  tool de los agentes llega a `POST /nube/tareas/:id/entregar`.
- `infra/nube/tarea/hermes-github` corre fuera de los contenedores de Claude. Aplica el parche en un contenedor sin permiso, y
  otro sube `hermes/<id>` y abre el PR. Nunca escribe en la rama principal ni en `.github/workflows`.
- El permiso sale de una app de GitHub (secreto `github-app` en Key Vault): dura 1 hora y vale para un repo. Un repo privado se
  clona con uno de solo lectura que Claude no ve.
- Conectar la cuenta: `python3 infra/nube/conectar-github.py` y dos clics. Otra organización: instalar la misma app allá (la
  aprueba un dueño), agregar el repo a `~/.hermes-os/nube.json` y correr `desplegar.sh`.
- Prueba: `python3 infra/nube/tarea/prueba_github.py`.

## Configuración
- `~/.hermes-os/nube.json`: `{ buzon, sesion, repos: [{ repo, rama?, comprobar? }] }`. `sesion` es la carpeta de la sesión de `az` con
  permiso sobre el buzón. Sin ese archivo la vista dice que esta máquina no tiene nube.
- La lista de repos se valida dos veces: aquí y en el servidor (`/etc/hermes/repos`, la escribe `desplegar.sh`: **desplegar
  desde un Mac reemplaza la lista con la suya**).
- Claves: solo la de Claude, en Key Vault (`guardar-clave.sh`). El buzón se abre por identidad, sin llaves.

## Operar
- `infra/nube/en.sh` corre un comando en el servidor; `desplegar.sh` actualiza el ejecutor. **Desplegar reinicia el
  servicio: corta la tarea que esté corriendo.**
- El contenedor no llega a la identidad de la máquina, a la red interna ni al propio servidor. Sí recibe la clave de
  Claude, por eso solo se aceptan repos de confianza.

# Hermes en el servidor (modo nube)

El mismo agente y la misma web, corriendo en el servidor con `HERMES_NUBE=on`. Plan: `openspec/changes/hermes-siempre-encendido/`.

- **Qué puede:** `apps/agent/src/nube/modo.ts` tiene dos listas cerradas, tools y rutas. **Una tool o ruta nueva nace apagada en
  la nube** hasta agregarla ahí. Sin terminal, Mac, luces, correo ni finanzas. El agente general, que en la Mac no tiene
  límite de carpetas, allá sí: solo notas, adjuntos y repos.
- **Código:** `cloud_task` y `cloud_task_status` (`nube/tools.ts`) piden una tarea aislada. El buzón allá es una carpeta
  (`carpeta` en `nube.json`): Hermes escribe en `entra/`; `sale/` es de solo lectura para él.
- **Claves:** la de Claude llega de Key Vault a `/run` (memoria) al arrancar; la de la API nace en el servidor
  (`/etc/hermes/os-llave`) y va dentro de la web: quien está en la red de Tailscale tiene acceso completo a este Hermes.
- **Web:** `NEXT_PUBLIC_HERMES_NUBE=on` deja solo los agentes y la vista Nube (`EN_NUBE` en `lib/hermes.ts`).
- **Entrada:** Tailscale en el host (`hermes-nube.py` → `entrada()`), sin puertos abiertos. Sin autorizar, la vista Nube de la
  Mac muestra «Conectar»; ya autorizado, la dirección. Usa https si la cuenta tiene certificados y http si no (el micrófono
  del navegador exige https).
- **Notas:** `copiar-notas.sh` lleva solo las carpetas de `~/.hermes-os/nube-notas.json` y descarta lo que nombre a un cliente o
  parezca una clave. `--ver` cuenta sin copiar. Allá hay historial (`/datos/notas.git`): lo escrito en la nube gana.
  **Lo que Hermes escribe en la nube todavía no vuelve a la Mac.**

Operar: `subir-hermes.sh` empaca esta carpeta, construye allá (~4 min) y reinicia Hermes; `instalar-entrada.sh` instala
Tailscale; `hermes/hermes-aislar` son las reglas de red de los contenedores.

## Una sola conversación
- `apps/agent/src/nube/charlas.ts`: cada lado publica SOLO lo hablado en él (`charlas/<lado>/<agente>.json` en el buzón) y junta lo del otro. Nadie edita lo ajeno, así que no hay choques aunque los dos hayan estado sin red. Lo recibido lleva `de` y `llegado`.
- El modelo se entera: `frenteTurn` agrega lo hablado en el otro lado desde su última respuesta (`sinContar`).
- **Filtro:** la Mac no publica un intercambio que case con `saltar` de `nube-notas.json` o parezca tener una clave. Es por palabras: una alusión sin el nombre sí pasa. Sin ese archivo no publica nada. No viajan tarjetas, pasos ni archivos (solo su nombre).
- Van Hermes y los agentes de `agentes` en `nube-notas.json`. Un agente de ensayo en la Mac (`HERMES_JOBS=off`) no participa. Demora: unos 15-30 s.
- Un agente puede tener papel propio: `instrucciones` en `frentes.json` (así es el tutor de inglés).

## Vincular un teléfono
- `apps/agent/src/aparatos/`: `POST /aparatos/codigo` da un código de 8 letras (10 minutos, un uso, se quema a los 5 intentos); el teléfono lo cambia en `POST /aparatos/canje` (la única ruta sin permiso) por uno propio `hap_…`. En `~/.hermes-os/aparatos.json` queda solo la huella. Un aparato no puede crear códigos ni quitar a otros.
- La Mac y la nube dan permisos distintos: cada uno sirve solo en su Hermes. No depende de Supabase.
- Web: vista Nube → «Vincular teléfono». En Android aparece «Abrir en Hermes Phone» (enlace `hermes://vincular`, solo hacia esa app y sin secretos: lleva el código de un uso).
- Teléfono (0.5.0): los bots de la nube llevan `nube:` en el id (`core/Nube.kt`) y de ahí sale a dónde va cada pedido. Sin dictado propio en la nube: se usa el del teclado.

## Respaldo
- `hermes-respaldo.timer` en el servidor, cada día a las 8:00 UTC: copia `/srv/hermes/os/datos` (sin repos ni caché) al contenedor privado `respaldos`, la baja, revisa la suma, la abre y verifica el git de las notas. Solo entonces cuenta: la vista Nube muestra la fecha, o «atrasado» con más de 36 horas.
- Se guardan 30 días y lo borrado se recupera durante 14 (`respaldo.tf`). Instalar y probar ya: `infra/nube/instalar-respaldo.sh`.

## Contra qué se revisó
Buenas prácticas de Hermes Agent (Nous Research, docs de móvil, seguridad y respaldo) frente a lo nuestro:

| Práctica | Aquí |
|---|---|
| Entrada privada (Tailscale Serve, nunca Funnel ni puertos abiertos) | Sí; falta autorizar la cuenta y encender certificados HTTPS |
| Vincular con código de 8 letras, vencimiento y tope de intentos | Sí |
| Contenedor sin root, con topes de memoria y procesos | Sí |
| Claves fuera del disco y del código | Sí, en Key Vault |
| Copia de todo y restauración probada | Sí |
| Permisos pendientes contestados desde el teléfono | Solo con la Mac; en la nube no hay acciones que los pidan |
| Aviso si el servidor se cae o si algo falla | Falta: hoy solo se ve al abrir la vista Nube |
| Actualización periódica | El sistema se actualiza solo; Hermes, a mano con `subir-hermes.sh` |
| Mover un agente con su historial | La conversación se comparte; las notas de la nube aún no vuelven |
