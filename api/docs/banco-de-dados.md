# Banco de dados

PostgreSQL 16 com extensões `vector` e `btree_gist`. Schema em [`sql/001_init.sql`](../sql/001_init.sql), [`sql/002_holidays.sql`](../sql/002_holidays.sql), [`sql/003_attendee_guardrail.sql`](../sql/003_attendee_guardrail.sql), [`sql/004_users_sessions.sql`](../sql/004_users_sessions.sql), [`sql/005_agent_pause.sql`](../sql/005_agent_pause.sql) e [`sql/006_appointment_notices.sql`](../sql/006_appointment_notices.sql), aplicados em ordem. Bancos novos recebem todos pelo compose; num banco existente, aplicar o arquivo novo à mão, uma vez. Checkpoints do LangGraph são criados pelo `setup()` de `langgraph-checkpoint-postgres`, não pelo SQL manual.

```mermaid
erDiagram
  contacts ||--o{ messages : tem
  contacts ||--o{ appointments : agenda
  appointments ||--o{ appointment_notices : avisa
  services ||--o{ appointments : define
  contacts ||--o{ agent_runs : gera
  messages ||--o| agent_runs : origina
  knowledge_documents ||--o{ knowledge_chunks : contem
  users ||--o{ auth_sessions : abre
```

## Tabelas

| Tabela | Finalidade | Campos principais |
|---|---|---|
| `contacts` | Clientes | `wa_jid` (único), `phone`, `name`, `agent_paused_at` (nulo = agente ativo), `agent_paused_by`, `name_edited` (nome corrigido no painel), `notes` (interno) |
| `messages` | Histórico e idempotência | `wa_message_id` (único), `direction`, `type`, `content`, `transcription`, `status`, `error`, `sent_at`, `by_team` (equipe, pelo celular), `unread_by_agent` (chegou com o agente parado) |
| `services` | Serviços agendáveis | `name` (único, sem diferenciar maiúsculas), `duration_minutes`, `price_cents`, `active` |
| `business_hours` | Horário de atendimento por dia | `weekday` (0–6), `opens_at`, `closes_at` |
| `holidays` | Feriados, dia inteiro ou parte dele | `date` (única), `name`, `repeats_yearly`, `closed_from`, `closed_until` |
| `appointments` | Agendamentos | `starts_at`, `ends_at`, `status`, `attendee_name` (só quando não é o contato), `google_event_id`, `sync_status`, `sync_error`, `sync_attempts` |
| `appointment_notices` | O que a equipe marcou ou mudou, e o aviso ao cliente | `kind`, `previous_starts_at`, `starts_at`, `reason`, `created_by`, `message_id`, `status` |
| `knowledge_documents` | Arquivos enviados | `filename` (único), `storage_path`, `content_hash`, `status`, `error` |
| `knowledge_chunks` | Trechos com vetor e texto | `document_id`, `position`, `heading`, `content`, `embedding vector(384)`, `tsv` gerado |
| `agent_runs` | Auditoria do agente | `model`, `prompt_tokens`, `completion_tokens`, `latency_ms`, `tool_calls` (JSONB), `guardrail`, `error` |
| `users` | Usuários da API | `name`, `email` (único, sem diferenciar maiúsculas), `password_hash` (Argon2id), `role`, `active` |
| `auth_sessions` | Sessões de login; os tokens não são gravados | `user_id`, `refresh_jti`, `previous_jti`, `rotated_at`, `expires_at`, `revoked_at` |

## Regras de integridade

- Sobreposição de agendamentos ativos é bloqueada por `EXCLUDE USING gist` sobre `tstzrange(starts_at, ends_at)` com `status = 'scheduled'`.
- `ends_at > starts_at` em `appointments`; `closes_at > opens_at` em `business_hours`; `closed_until > closed_from` em `holidays`.
- `knowledge_chunks` apaga em cascata com o documento.
- `google_event_id` é único; um agendamento nunca gera dois eventos.

## Índices de busca

- `knowledge_chunks.embedding`: HNSW com `vector_cosine_ops`.
- `knowledge_chunks.tsv`: GIN.
- `messages (contact_id, sent_at DESC)`: histórico por cliente.
- `appointments (starts_at)`: agenda por período.

## Decisões

- Timestamps em `timestamptz`; exibição na zona do negócio fica na aplicação.
- Logs não ficam no banco (ver [arquitetura.md](arquitetura.md#logs)).
- Dimensão do vetor é 384 (e5-small). Trocar de modelo exige nova coluna ou reindexação, ver [embeddings.md](integracoes/embeddings.md).
