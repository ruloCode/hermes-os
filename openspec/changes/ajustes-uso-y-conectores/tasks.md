# Tareas

## 1. Uso y ventana de Ajustes
- [x] 1.1 Ventana con teclado, foco y hoja completa en 390 px. Conectores no aparece hasta la fase 2
- [x] 1.2 Reparto por agente, tarea y modelo en `GET /usage/reparto`, con tests
- [x] 1.3 Anotar el agente en specs y dictado
- [x] 1.4 Sección Uso

## 2. Conectores que ya existen
- [x] 2.1 Registro, prueba con freno y estados, con tests
- [x] 2.2 Cortar los reintentos del calendario tras `invalid_grant`
- [x] 2.3 Lista y detalle. Google es UN conector (un solo permiso para Calendar, Gmail y YouTube). «Quién lo usa» espera a la fase 4, cuando el servidor lo aplique
- [x] 2.4a Reconectar Google desde la interfaz
- [ ] 2.4b El dueño autoriza y confirma que la app OAuth está publicada («In production»)

## 3. Crear y editar agentes
- [ ] 3.1 Rutas para crear y editar, validadas en `shared`
- [ ] 3.2 «Agente nuevo» y edición en la ficha

## 4. Permisos por agente y apps nuevas
- [x] 4.1 Filtro de tools por agente en el servidor, con test de acceso negado
- [x] 4.2 OAuth para MCP remoto y secretos con permisos 600
- [x] 4.3 Galería con 16 apps, detalle, aprobación de cambios en la conversación y el servidor de un frente como conector
- [ ] 4.4 El dueño conecta la primera app real
