## 0. Rescatar los datos
> 0.2 y 0.3 siguen en `segundo-cerebro`.
- [ ] 0.1 Recuperar el acceso a Supabase
- [ ] 0.2 Copia completa, cifrada, en dos lugares; restaurarla en una base local y comparar
- [ ] 0.3 Copia de notas y de los datos sueltos del agente

## 1. Prueba de una tarea
- [x] 1.1 Máquina, red cerrada y Key Vault con Terraform
- [ ] 1.1b Avisos de presupuesto
- [x] 1.2 Claude en el servidor y tareas reales pedidas desde `/nube`
- [ ] 1.2b Repetir con los computadores apagados (hoy el pedido sale de la Mac)
- [x] 1.3 Comprobar que la tarea no alcanza llaves, base ni rama principal
- [ ] 1.4 Medir memoria, duración y gasto; decidir si se sigue

## 2. Datos
> Reemplazada por `segundo-cerebro` (fases 2 y 3).
- [ ] 2.1 PostgreSQL, PostgREST y migraciones; correr las pruebas del agente contra ellos
- [ ] 2.2 Login propio en agente y teléfono (se hace antes, en `hermes-siempre-encendido`)
- [ ] 2.3 Ensayo de migración, comparación por tabla y vuelta atrás probada
- [ ] 2.4 Corte y respaldo diario; Supabase queda en solo lectura hasta confirmar

## 3. Cerebro
- [ ] 3.1 (parte en `hermes-siempre-encendido`) Agente y web en la nube con las funciones de Mac detrás de «manos»
- [ ] 3.2 Pasar tareas programadas y juntas; un solo escritor
- [ ] 3.3 Una semana en paralelo antes de apagar el agente de la Mac

## 4. Modelos de respaldo
- [ ] 4.1 Evaluación con tareas reales para comparar modelos
- [ ] 4.2 Orden de respaldo, tope de gasto y aviso visible
- [ ] 4.3 GPU por horas solo si la evaluación lo justifica
