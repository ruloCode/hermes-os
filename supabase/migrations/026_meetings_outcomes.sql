-- Hermes OS · migración 026 — lo que DEJA una junta, estructurado
-- Decisiones, compromisos por persona, preguntas abiertas y riesgos
-- ({decisions, commitments, questions, risks, people}). La verdad sigue siendo
-- el frontmatter del .md del vault; esta columna es su espejo para leerlo
-- desde otra máquina. Aditiva: el agente funciona igual sin ella (espeja sin
-- decisiones y lo avisa una vez en el log).
alter table meetings add column if not exists outcomes jsonb;
