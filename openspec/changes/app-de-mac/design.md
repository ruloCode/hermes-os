# Decisiones

- **Electron, no Tauri ni Swift.** Las juntas usan `getDisplayMedia`, AudioWorklet y MediaPipe, probados en
  Chromium. WKWebView es más limitado ahí y rehacer las vistas en Swift duplicaría la interfaz.
- **Puente local.** La ventana abre siempre `http://localhost:31420` (tablero) y `:31421` (agente), y la app
  reenvía al centro. Da contexto seguro sin banderas, y pasar de red local a Tailscale no recarga la página.
  Escucha solo en 127.0.0.1 y rechaza un `Host` ajeno.
- **Rutas.** Esta máquina → red local → Tailscale → lo escrito a mano. Se aprenden de `/health`, igual que
  Hermes Phone. Solo redes privadas, y solo quien responde `hub: true`: una réplica no cuenta.
- **Sonido de la llamada.** `loopback` de Chromium (CoreAudio Tap): el de ESTA Mac. El ayudante nativo del
  agente capta el del centro. El video que exige la API es el de la propia página, así que no pide permiso
  de pantalla.
- **Límites de Electron.** No sirven el reconocedor de voz de Chrome (el dictado muestra el texto al
  terminar) ni Document PiP (la ventanita se oculta hasta tener una ventana propia).
- **Firma local.** Sin cuenta de desarrollador de Apple; al reinstalar, macOS puede volver a pedir permisos.
  Se reinstala solo cuando cambia `apps/desktop`.
