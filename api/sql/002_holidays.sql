-- 002_holidays.sql — feriados e nome único de serviço
-- Só acrescenta; aplicar uma vez em bancos criados com 001_init.sql.

BEGIN;

-- closed_from e closed_until nulos = dia inteiro fechado.
-- Só closed_from: fecha a partir dela. Só closed_until: abre a partir dela.
CREATE TABLE holidays (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    date           date NOT NULL UNIQUE,
    name           text NOT NULL,
    repeats_yearly boolean NOT NULL DEFAULT false,
    closed_from    time,
    closed_until   time,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CHECK (closed_until > closed_from)
);

-- O agente encontra o serviço pelo nome, sem diferenciar maiúsculas
CREATE UNIQUE INDEX services_name_unique ON services (lower(name));

COMMIT;
