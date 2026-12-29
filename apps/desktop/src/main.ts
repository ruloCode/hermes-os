// Hermes para Mac: la ventana del Hermes central. Los agentes, las juntas y los
// datos viven en el centro; aquí solo está lo que necesita ser de ESTA Mac.

import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, Menu, powerMonitor, session, shell, systemPreferences } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Center } from "./center.ts";
import { startProxy } from "./proxy.ts";
import { webBase } from "./routes.ts";

const LOCAL_WEB = 31420;
const LOCAL_AGENT = 31421;
const ORIGIN = `http://localhost:${LOCAL_WEB}`;
const AGENT_URL = `http://localhost:${LOCAL_AGENT}`;
const asset = (name: string) => join(app.getAppPath(), "assets", name);

let win: BrowserWindow | null = null;
let quitting = false;

const ours = (url: string) => {
  try {
    return new URL(url).origin === ORIGIN;
  } catch {
    return false;
  }
};

/** Un enlace de afuera se abre en el navegador de siempre, nunca dentro de Hermes. */
function openOutside(url: string): void {
  if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
}

function allowMedia(): void {
  const s = session.defaultSession;
  const allowed = new Set(["media", "display-capture", "notifications", "clipboard-read", "clipboard-sanitized-write", "fullscreen", "pointerLock"]);
  s.setPermissionCheckHandler((_wc, permission, origin) => allowed.has(permission) && ours(origin));
  s.setPermissionRequestHandler((wc, permission, callback, details) => {
    if (!allowed.has(permission) || !ours(details.requestingUrl || wc.getURL())) return callback(false);
    if (permission !== "media") return callback(true);
    const types = "mediaTypes" in details ? (details.mediaTypes ?? []) : [];
    void (async () => {
      for (const t of types)
        if (!(await systemPreferences.askForMediaAccess(t === "video" ? "camera" : "microphone"))) return callback(false);
      callback(true);
    })();
  });
  // Con audio = una junta: el sonido de la Mac, sin elegir pestaña. El video no se
  // usa, así que va el de la propia página y no hace falta permiso de pantalla.
  s.setDisplayMediaRequestHandler((request, callback) => {
    if (!ours(request.securityOrigin)) return callback({});
    if (request.audioRequested && request.frame) return callback({ video: request.frame, audio: "loopback" });
    desktopCapturer.getSources({ types: ["screen"] }).then(
      (sources) => callback(sources[0] ? { video: sources[0] } : {}),
      () => callback({}),
    );
  });
}

interface Bounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
}
const boundsFile = () => join(app.getPath("userData"), "window.json");
function readBounds(): Bounds {
  try {
    const b = JSON.parse(readFileSync(boundsFile(), "utf8")) as Bounds;
    if (b.width >= 960 && b.height >= 600) return b;
  } catch {
    /* primera vez */
  }
  return { width: 1440, height: 900 };
}

function createWindow(): void {
  win = new BrowserWindow({
    ...readBounds(),
    minWidth: 960,
    minHeight: 600,
    title: "Hermes",
    show: false,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: "#131417",
    webPreferences: {
      preload: asset("preload.cjs"),
      additionalArguments: [`--hermes-agent=${AGENT_URL}`],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Una junta sigue corriendo con la ventana tapada o cerrada.
      backgroundThrottling: false,
    },
  });
  const w = win;
  w.once("ready-to-show", () => w.show());
  // Como cualquier app de Mac: cerrar la ventana no cierra la app (ni corta una junta).
  w.on("close", (e) => {
    try {
      writeFileSync(boundsFile(), JSON.stringify(w.getNormalBounds()));
    } catch {
      /* solo se pierde el tamaño */
    }
    if (quitting) return;
    e.preventDefault();
    if (w.isFullScreen()) {
      w.once("leave-full-screen", () => w.hide());
      w.setFullScreen(false);
    } else w.hide();
  });
  w.on("closed", () => (win = null));
  w.webContents.on("will-navigate", (e) => {
    if (ours(e.url)) return;
    e.preventDefault();
    openOutside(e.url);
  });
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (ours(url)) return { action: "allow" };
    openOutside(url);
    return { action: "deny" };
  });
  // La página pide confirmar (hay una junta): Electron no muestra nada por su cuenta.
  w.webContents.on("will-prevent-unload", (e) => {
    const leave = dialog.showMessageBoxSync(w, {
      type: "warning",
      message: "Hay una junta en curso",
      detail: "Si sales ahora, deja de escuchar.",
      buttons: ["Seguir en la junta", "Salir"],
      defaultId: 0,
      cancelId: 0,
    });
    if (leave === 1) e.preventDefault();
    else quitting = false;
  });
  void w.loadURL(ORIGIN);
}

function showWindow(): void {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function buildMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Hermes",
        submenu: [
          { role: "about", label: "Acerca de Hermes" },
          { type: "separator" },
          { role: "hide", label: "Ocultar Hermes" },
          { role: "hideOthers", label: "Ocultar otros" },
          { role: "unhide", label: "Mostrar todo" },
          { type: "separator" },
          { role: "quit", label: "Salir de Hermes" },
        ],
      },
      {
        label: "Edición",
        submenu: [
          { role: "undo", label: "Deshacer" },
          { role: "redo", label: "Rehacer" },
          { type: "separator" },
          { role: "cut", label: "Cortar" },
          { role: "copy", label: "Copiar" },
          { role: "paste", label: "Pegar" },
          { role: "pasteAndMatchStyle", label: "Pegar sin formato" },
          { role: "selectAll", label: "Seleccionar todo" },
        ],
      },
      {
        label: "Visualización",
        submenu: [
          { label: "Ir al inicio", accelerator: "CmdOrCtrl+Shift+H", click: () => (showWindow(), void win?.loadURL(ORIGIN)) },
          { role: "reload", label: "Recargar" },
          { type: "separator" },
          { role: "resetZoom", label: "Tamaño real" },
          { role: "zoomIn", label: "Acercar" },
          { role: "zoomOut", label: "Alejar" },
          { type: "separator" },
          { role: "togglefullscreen", label: "Pantalla completa" },
          { role: "toggleDevTools", label: "Herramientas de desarrollo" },
        ],
      },
      {
        role: "window",
        label: "Ventana",
        submenu: [
          { role: "minimize", label: "Minimizar" },
          { role: "close", label: "Cerrar" },
        ],
      },
    ]),
  );
}

async function main(): Promise<void> {
  await app.whenReady();
  const center = new Center(join(app.getPath("userData"), "center.json"));
  const page = readFileSync(asset("connect.html"));
  const refresh = () => void center.refresh();
  try {
    await startProxy({
      port: LOCAL_WEB,
      upstream: () => (center.current ? webBase(center.current) : null),
      onFailure: refresh,
      offline: (req, res) => {
        const html = req.headers.accept?.includes("text/html");
        res.writeHead(html ? 200 : 503, { "content-type": html ? "text/html; charset=utf-8" : "text/plain", "cache-control": "no-store" });
        res.end(html ? page : "");
      },
    });
    await startProxy({
      port: LOCAL_AGENT,
      upstream: () => center.current,
      onFailure: refresh,
      // Con CORS para que la página lea «sin conexión» y no un error opaco.
      offline: (_req, res) => void res.writeHead(503, { "access-control-allow-origin": ORIGIN }).end(),
    });
  } catch (err) {
    dialog.showErrorBox("Hermes no pudo abrir", `Otro programa usa el puerto ${LOCAL_WEB} o ${LOCAL_AGENT}.\n\n${String(err)}`);
    return app.exit(1);
  }

  ipcMain.handle("center:status", (e) => {
    if (!ours(e.senderFrame?.url ?? "")) return null;
    if (!center.current) refresh();
    return { connected: !!center.current, searched: center.searched, known: center.known };
  });
  ipcMain.handle("center:connect", (e, address: string) =>
    ours(e.senderFrame?.url ?? "") ? center.connect(address) : null,
  );

  allowMedia();
  buildMenu();
  await center.refresh();
  createWindow();
  setInterval(refresh, 60_000);
  powerMonitor.on("resume", refresh);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", showWindow);
  app.on("activate", () => app.isReady() && showWindow());
  app.on("before-quit", () => (quitting = true));
  app.on("window-all-closed", () => undefined);
  void main();
}
