# App de Mac

## Por qué
Hermes vive en una pestaña de Chrome: compite con las demás, no oye las llamadas sin compartir pestaña y
desde otra Mac no hay micrófono (Chromium solo lo da en `localhost` o `https`). Además, tener un Hermes
completo en cada Mac obliga a copiar notas, llaves y memoria.

## Qué cambia
Una app de Mac (`apps/desktop`, Electron) que es la ventana del Hermes central (`HERMES_HUB=on`). Todas las
Macs ven lo mismo porque los datos viven en un solo lugar.

## Qué no cambia
- La interfaz sigue en `apps/web` y la sirve el centro: publicar la web actualiza todas las apps.
- Agentes, juntas, memoria y llaves se quedan en el centro.
- Sin red hacia el centro, la app no muestra datos.
