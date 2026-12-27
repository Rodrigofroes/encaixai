-- 003_attendee_guardrail.sql — nome de quem será atendido e registro dos guardrails
-- Só acrescenta; aplicar uma vez em bancos que já têm 002_holidays.sql.

BEGIN;

-- Preenchido só quando não é o próprio contato
ALTER TABLE appointments ADD COLUMN attendee_name text;

-- Categoria encontrada: offense, threat, injection, too_long e/ou output. Nulo = normal
ALTER TABLE agent_runs ADD COLUMN guardrail text;

COMMIT;
