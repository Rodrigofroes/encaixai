-- 006_appointment_notices.sql — dados do cliente editados no painel e avisos de agendamentos feitos pela equipe
-- Só acrescenta; aplicar uma vez em bancos criados com 001 a 005.

BEGIN;

-- Nome corrigido no painel: o do WhatsApp não o substitui mais
ALTER TABLE contacts ADD COLUMN name_edited boolean NOT NULL DEFAULT false;
-- Observações internas: nem o agente nem o cliente as veem
ALTER TABLE contacts ADD COLUMN notes text;

-- O que a equipe fez pelo painel e o aviso ao cliente, enviado depois que o Google aceita a mudança
CREATE TABLE appointment_notices (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id     uuid NOT NULL REFERENCES appointments (id) ON DELETE CASCADE,
    kind               text NOT NULL CHECK (kind IN ('created', 'rescheduled')),
    previous_starts_at timestamptz,
    starts_at          timestamptz NOT NULL,
    reason             text,
    created_by         uuid REFERENCES users (id) ON DELETE SET NULL,
    message_id         uuid REFERENCES messages (id) ON DELETE SET NULL,
    -- superseded = houve outra mudança antes do envio; skipped = número fora de ALLOWED_PHONES
    status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'superseded', 'skipped')),
    created_at         timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'rescheduled') = (previous_starts_at IS NOT NULL))
);
CREATE INDEX appointment_notices_appointment_idx ON appointment_notices (appointment_id, created_at);
CREATE INDEX appointment_notices_pending_idx ON appointment_notices (created_at) WHERE status = 'pending';
-- A agenda é lida por período
CREATE INDEX appointments_starts_idx ON appointments (starts_at);

COMMIT;
