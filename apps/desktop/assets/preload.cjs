// Lo único que la página ve de la app. El resto del sistema queda del otro lado.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hermesDesktop", {
  agentUrl: process.argv.find((a) => a.startsWith("--hermes-agent="))?.slice("--hermes-agent=".length),
  status: () => ipcRenderer.invoke("center:status"),
  connect: (address) => ipcRenderer.invoke("center:connect", String(address)),
});

window.addEventListener("DOMContentLoaded", () => {
  document.documentElement.dataset.desktop = "mac";
});
