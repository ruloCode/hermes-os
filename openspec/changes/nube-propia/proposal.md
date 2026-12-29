# Nube propia

Estado: **en prueba** con la cuenta gratis de Azure (`infra/nube`). Los datos siguen donde estaban.

## Por qué
Hermes depende de que un computador esté prendido y de un servicio de datos con cuota ajena. Cuando la
cuota se agota, finanzas, hábitos, tareas, memoria nueva y login dejan de funcionar a la vez.

## Qué cambia
- El agente, la web y las tareas programadas corren en una máquina propia en la nube.
- Cada cambio de código corre en un contenedor aislado sobre un clon de GitHub y entrega una rama.
- Los datos pasan a un PostgreSQL propio, con respaldos que se prueban.
- Hay modelos de respaldo cuando Claude no está disponible.
- Los computadores pasan a ser «manos» opcionales: luces, TV, apps de Mac y repos sin subir.

## Qué no cambia
- La interfaz, el contrato de chat y las confirmaciones en el teléfono.
- Datos clínicos y repos de clientes no entran sin autorización expresa.
