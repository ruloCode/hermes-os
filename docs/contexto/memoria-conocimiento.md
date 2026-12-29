# Memoria y capa de conocimiento

> Cuándo leerlo: tocar memorias, búsqueda de conocimiento, embeddings o el vault como fuente.

- Memoria/preferencias/presencia viven en **Supabase** (pgvector); el **vault de Obsidian** es la verdad de proyectos (frontmatter `estado` + secciones "Estado Actual"/"Tareas Pendientes").
- **Capa de conocimiento unificada** (migraciones 009/010): el RPC `match_knowledge` busca semánticamente en memorias + reuniones + ejecuciones + conversaciones (texto/voz) + vault (`vault_docs`). Cliente en `apps/agent/src/knowledge.ts`; backfill: `pnpm backfill:knowledge`.

## Los archivos mandan (segundo cerebro, fase 1 — `openspec/changes/segundo-cerebro`)

- **Recuerdos:** `~/.hermes-os/memoria/recuerdos.jsonl` (`memoria/recuerdos.ts`, solo se agrega; gana la última línea de cada id). Supabase recibe un espejo si responde.
- **Índice:** memorias, notas del vault y conversaciones salen de archivos (`memoria/fuentes-archivos.ts`); lo que aún solo está en la base se relee cada 6 h.
- **Anotar:** la nota se escribe en `00 Inbox` del vault ANTES de llamar al modelo (`frentes/nota-archivo.ts`). Sin archivo no se da por recibida.
- **Historial:** job `notas-historial` (cada minuto), repositorio aparte en `~/.hermes-os/notas-historial.git`; si algo cambió, sincroniza el índice.
- **Copia:** job `copia-local` (`memoria/copia.ts`), una al día en `~/Documents/copias-hermes` (7 guardadas) y en `HERMES_BACKUP_DISK` cuando esté montado; el audio de juntas y las exportaciones van solo al segundo disco. Sin secretos; sin cifrar todavía.
- Estado en `/memoria/status` (`notas`, `copia`) y en MEMORIA → Conocimiento.
