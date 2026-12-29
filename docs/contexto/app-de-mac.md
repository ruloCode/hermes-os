# App de Mac

> Cuándo leerlo: tocar `apps/desktop`, instalar Hermes en otra Mac, audio de llamadas en la app.

- **Qué es**: «Hermes OS.app» (Electron) = la ventana del centro. La interfaz la sirve el centro; publicar `apps/web` actualiza todas las apps. Solo se reinstala si cambia `apps/desktop`.
- **Puente** (`src/proxy.ts`): la ventana abre `localhost:31420` (web) y `:31421` (agente), reenviados a la ruta viva (`src/center.ts`, `src/routes.ts`). Config en `~/Library/Application Support/Hermes OS/center.json`.
- **La web la reconoce** con `desktopApp()` (`apps/web/src/lib/desktop.ts`); `html[data-desktop]` reserva el espacio de los botones de la ventana.
- **No funcionan en Electron**: el reconocedor de voz de Chrome y Document PiP; la web los apaga en la app.
- **Comandos** (en `apps/desktop`): `pnpm test`, `pnpm start` (sin empaquetar), `pnpm run app --install` (arma, firma e instala; deja `out/Hermes-OS.zip` para otra Mac). Copiar el zip por `scp`: por AirDrop macOS lo pone en cuarentena.
- **Revisarla por dentro**: abrirla con `--args --remote-debugging-port=9333` y conectarse por CDP. Cerrarla y abrirla normal al terminar.
- Decisiones y pendientes: `openspec/changes/app-de-mac/`.
