Cada fase sirve por sí sola. No se pasa a la siguiente sin cumplir su **puerta**.

## 1. Que nada se pierda (sin Azure nuevo, sin Supabase)
- [ ] 1.1 Copia de hoy de notas y datos del agente en un segundo disco, abierta y comparada
- [x] 1.2 Historial git de las notas en la mini, con versión automática
- [x] 1.3 «Anotar» escribe en `00 Inbox`, sin vencimiento; migrar lo que haya en `notas.json`
- [x] 1.4 Los recuerdos se guardan en archivos; importar los 228 que tiene el índice
- [x] 1.5 El índice lee notas, juntas, recuerdos y conversaciones desde los archivos
- [x] 1.6 Estado visible: última nota indexada, última copia y fuentes con error
- [x] **Puerta:** 200 notas de prueba, con el agente matado a mitad de camino: 200 guardadas, 0 repetidas, todas buscables


Hecho el 2026-12-25. 1.1 espera el segundo disco: la copia diaria ya existe en la mini y sube sola al disco (`HERMES_BACKUP_DISK`)
cuando se monte, todavía sin cifrar; falta abrirla allí y compararla. 1.6 se ve en MEMORIA → Conocimiento.

## 2. Copias de verdad
- [ ] 2.1 Ensayar `restic` y `pgBackRest` contra Blob con datos inventados; confirmar o cambiar la elección
- [ ] 2.2 Copia diaria cifrada de la mini y del servidor; llave en tres lugares
- [ ] 2.3 Copia en disco externo al conectarlo
- [ ] 2.4 Restauración mensual automática en una carpeta vacía, con comparación y aviso
- [ ] 2.5 Copia semanal sellada (sin bloquear hasta el sí del dueño)
- [ ] **Puerta:** restaurar en otro equipo usando solo la llave fuera de línea, en menos de 1 hora

## 3. Base propia
- [ ] 3.1 PostgreSQL y PostgREST en el servidor; medir memoria junto al agente y una tarea
- [ ] 3.2 Migraciones y pruebas del agente contra la base nueva
- [ ] 3.3 Exportar Supabase cuando responda; cargar y comparar tabla por tabla (cantidad y suma de verificación)
- [ ] 3.4 Réplica en la mini (requiere Tailscale en la mini, lo instala el dueño)
- [ ] 3.5 Corte: un solo escritor, vuelta atrás probada, Supabase intacto 30 días
- [ ] **Puerta:** apagar el servidor, promover la mini y seguir trabajando sin perder más de 5 minutos

## 4. Las mismas notas en los dos lados
- [ ] 4.1 Ida y vuelta de la zona `personal` en menos de 1 minuto; hoy lo escrito en la nube no vuelve
- [ ] 4.2 Conflictos: guardar las dos versiones y avisar
- [ ] 4.3 Recibo «con copia» en el teléfono
- [ ] 4.4 Búsqueda en la nube solo con la zona `personal`; decidir con medición si los vectores se calculan allá o llegan de la mini
- [ ] **Puerta:** editar en los dos lados sin red durante un día y volver a conectar sin perder una línea

## 5. Que ordene solo
- [ ] 5.1 Conjunto de 60 preguntas reales con su respuesta, aprobado por el dueño; medir el punto de partida
- [ ] 5.2 Hechos con vigencia y reemplazo
- [ ] 5.3 Curador nocturno: enlaza, actualiza páginas de tema, índice y registro
- [ ] 5.4 Revisión semanal: contradicciones, notas sueltas y temas sin fuente, en una sola lista
- [ ] **Puerta:** 90 % de aciertos entre los 5 primeros y 0 cambios en textos del dueño

## 6. Que gaste menos
- [ ] 6.1 Desglose por turno: fijo, historial, memoria y herramientas, en `/gasto`
- [ ] 6.2 Retomar conversaciones frías desde un resumen
- [ ] 6.3 Tope a resultados de herramientas y a la memoria por turno
- [ ] 6.4 Aviso antes de un turno de más de 200.000 tokens
- [ ] **Puerta:** percentil 90 en 60.000 tokens o menos, sin bajar los aciertos de la fase 5

## Orden y fechas
La fase 1 va primero y habilita anotar sin límite. Las fases 2 y 3 terminan antes del 15 de enero de 2027, para llegar con
regreso probado al fin de la prueba de Azure. La 6 puede ir en paralelo desde la 6.1.

## Decisiones del dueño
- [ ] A. ¿Las notas de clientes pueden ir a Azure dentro de la copia cifrada? Propuesta: no; quedan en la mini y el disco externo
- [ ] B. Disco para la segunda copia. Propuesta: el externo que ya existe
- [ ] C. Lugar de la llave fuera de línea (papel o gestor de contraseñas)
- [ ] D. Al terminar la prueba: pagar, mudar o volver a la mini. Propuesta: decidir el 15 de enero con el gasto medido
- [ ] E. Bloquear la copia sellada
