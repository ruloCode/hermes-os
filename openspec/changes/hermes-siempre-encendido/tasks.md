## 0. Respaldo inmediato (lo hace el dueño, sin programar)
- [ ] 0.1 Instalar Claude Duet y probar un pedido con el teléfono
- [ ] 0.2 Conectar GitHub a Claude Code en la web y probar un repo propio

## 1. Hermes en el servidor, sin mandar todavía
- [x] 1.1 Imagen de Hermes para Linux ARM; que arranque aunque falten Supabase y las funciones de Mac
- [x] 1.2 Modo nube: chat sin terminal, lectura de notas y repos, y herramienta para crear tareas
- [x] 1.3 Secretos desde Key Vault: solo los necesarios, no el `.env` completo
- [ ] 1.4 Pruebas del agente en Linux y medición de memoria con una tarea a la vez

## 2. Entrar desde cualquier parte
- [ ] 2.1 Tailscale en servidor, teléfono y Macs (la cuenta la crea el dueño). Instalado en el servidor; falta que el dueño lo autorice
- [x] 2.2 Vincular y quitar aparatos, con pruebas de código vencido y aparato retirado
- [ ] 2.3 Hermes Phone 0.5.0: vinculación y bots de la nube aparte de los de la Mac (hecho, probado contra un agente de ensayo; falta en el teléfono real)

## 3. Una sola conversación
- [x] 3.1 Conversación compartida sin turnos: cada lado publica lo suyo y junta lo del otro (reemplaza el registro de quién está a cargo)
- [ ] 3.2 Copiar conversaciones y comparar cantidades; notas por git con lista de carpetas (sigue en `segundo-cerebro`, fase 4)
- [ ] 3.3 Ensayo de ida y regreso con datos de prueba, y luego con los reales
- [ ] 3.4 **Prueba final:** Mac apagada y teléfono con datos móviles

## 4. Entregar y aprobar
- [ ] 4.1 Proteger `main`, llave por repo y rama automática (requiere el sí del dueño)
- [ ] 4.2 Aprobaciones y avisos en el teléfono

## 5. Manos y cuidado
- [ ] 5.1 Conexión de la Mac con lista de acciones y órdenes que vencen
- [ ] 5.2 Copia diaria cifrada y restauración probada (hecho); falta el aviso de caída y de fin de prueba
- [ ] 5.3 Una semana de uso real; después, decidir si se paga, se muda o se regresa

## Decisiones del dueño
- [x] A. Agentes que se mudan primero (propuesta: Hermes y Personales)
- [ ] B. Autorización de Teker para sus notas y código
- [ ] C. Llave de GitHub y protección de `main`
- [ ] D. Qué hacer cuando termine la prueba gratis
