-- 005_agent_pause.sql — parar o agente em uma conversa e gravar o que a equipe responde
-- Só acrescenta; aplicar uma vez em bancos criados com 001 a 004.

BEGIN;

-- Nulo = o agente responde. Preenchido = parado desde esse horário
ALTER TABLE contacts ADD COLUMN agent_paused_at timestamptz;
ALTER TABLE contacts ADD COLUMN agent_paused_by uuid REFERENCES users (id) ON DELETE SET NULL;

-- Resposta escrita por uma pessoa, pelo celular
ALTER TABLE messages ADD COLUMN by_team boolean NOT NULL DEFAULT false;
-- Chegou com o agente parado: ele recebe um resumo destas mensagens quando voltar
ALTER TABLE messages ADD COLUMN unread_by_agent boolean NOT NULL DEFAULT false;

COMMIT;
