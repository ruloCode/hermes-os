# Finanzas: salir de deudas y decidir antes de gastar

> Cuándo leerlo: `/finanzas`, deudas, pagos pendientes, «puedes gastar al día», el próximo movimiento o la espera de 24 horas. El libro de movimientos y los avisos del banco están en `hermes-phone.md`.

- **La pantalla abre con lo que se puede hacer**: pestañas Hoy · Deudas · Mes (`views/FinanzasView.tsx`). Lo de antes (cifras, ritmo, movimientos, presupuestos) es «Mes».
- **Una sola respuesta: `GET /finance/home`** (`finance/debts.ts`, rutas en `debts-routes.ts`). Datos en `~/.hermes-os/finance/debts.json`: deudas, pendientes, abono mensual y compras en espera. Se escribe en serie con rename; un archivo dañado lanza.
- **Puedes gastar al día** = (pesos − pendientes − abono a deudas) ÷ días hasta el próximo ingreso con día fijo en el plan. Los dólares son reserva y no cuentan. Es distinto de `/finance/today` (que mide contra el plan del mes y todavía pinta Hermes Phone).
- **Próximo movimiento** (`nextMove`): UNO solo. Lo que vence en 3 días y alcanza → la gestión escrita en una deuda (`next`) → pendientes sin fecha → poner nombre a gastos → nada. «Nada» es una respuesta válida.
- **Orden de deudas** (`packages/shared/src/debt-plan.ts`): acuerdo por escrito → vencida → tasa más alta. Tasa desconocida = tope legal (`rate_cap`, hay que actualizarlo: la Superfinanciera lo certifica cada mes). La web simula con la misma función.
- **`hold`** = vencida con posible descuento: la plata se aparta y no se abona sin acuerdo.
- **Marcar pagado nunca duplica**: `findPaid` busca el gasto que ya llegó por aviso (±0,5 %, 7 días, sin enlazar). Si no lo ve, pregunta la cuenta y lo anota.
- **Cuotas**: un pendiente con `debt_id` baja también la deuda. Las deudas cubiertas por sus cuotas (`covered`) no se apartan ni se simulan dos veces.
- **Los fijos del plan** (vivienda, servicios, suscripciones, salud, educación) entran como pendientes 5 días antes de cada mes si `bills_month` está puesto.
- **Freno de compras** (`checkPurchase`): cabe si no pasa de un día; si toca lo apartado, no; en medio, 24 horas en espera. El asesor usa lo mismo con `check_purchase` y `get_debt_plan`, dentro del candado de finanzas del teléfono.
- **4x1000**: `finance/gmf.ts` (ver `hermes-phone.md`).
- **La clave del agente de finanzas cierra toda la plata en la Mac** (`finanzasCerradas` en `frentes/candado.ts`): cerrado, `/finance/*` responde 423 (menos los avisos del banco), las tools de voz contestan «están bloqueadas», y chat y tareas corren sin tools de finanzas ni acceso a sus archivos (`finance/guard.ts`, origen `mac-cerrada`). Solo aplica si hay un agente con `candado` y `finanzas`. El teléfono, con su propia credencial, sigue con la huella. Las tareas programadas no cambian. Lo ya escrito en conversaciones viejas no se tapa. En la web: `useCandadoFinanzas`.
