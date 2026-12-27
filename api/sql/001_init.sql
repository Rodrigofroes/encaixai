-- 001_init.sql — schema do Encaixaí
-- PostgreSQL 16 + pgvector. Executado uma vez na inicialização do volume.
-- Checkpoints do LangGraph são criados por langgraph-checkpoint-postgres (setup()).

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Clientes ----------------------------------------------------------------
CREATE TABLE contacts (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wa_jid      text NOT NULL UNIQUE,
    phone       text NOT NULL,
    name        text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Mensagens (histórico e idempotência) -----------------------------------
CREATE TABLE messages (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id    uuid NOT NULL REFERENCES contacts(id),
    wa_message_id text NOT NULL UNIQUE,
    direction     text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    type          text NOT NULL CHECK (type IN ('text', 'audio', 'image', 'document', 'other')),
    content       text,
    transcription text,
    media_mime    text,
    status        text NOT NULL DEFAULT 'received'
                  CHECK (status IN ('received', 'processing', 'processed', 'sent', 'failed', 'ignored')),
    error         text,
    sent_at       timestamptz NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_contact_sent_idx ON messages (contact_id, sent_at DESC);

-- Serviços ----------------------------------------------------------------
CREATE TABLE services (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name             text NOT NULL,
    description      text,
    duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
    price_cents      integer CHECK (price_cents >= 0),
    active           boolean NOT NULL DEFAULT true,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

-- Horário de atendimento --------------------------------------------------
CREATE TABLE business_hours (
    id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    weekday   smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),  -- 0 = domingo
    opens_at  time NOT NULL,
    closes_at time NOT NULL,
    CHECK (closes_at > opens_at),
    UNIQUE (weekday, opens_at)
);

-- Agendamentos ------------------------------------------------------------
CREATE TABLE appointments (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id      uuid NOT NULL REFERENCES contacts(id),
    service_id      uuid NOT NULL REFERENCES services(id),
    starts_at       timestamptz NOT NULL,
    ends_at         timestamptz NOT NULL,
    status          text NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled', 'cancelled', 'completed')),
    google_event_id text UNIQUE,
    sync_status     text NOT NULL DEFAULT 'pending'
                    CHECK (sync_status IN ('pending', 'synced', 'failed')),
    sync_error      text,
    sync_attempts   integer NOT NULL DEFAULT 0 CHECK (sync_attempts >= 0),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at > starts_at),
    -- Nenhum agendamento ativo pode sobrepor outro
    EXCLUDE USING gist (tstzrange(starts_at, ends_at, '[)') WITH &&)
        WHERE (status = 'scheduled')
);
CREATE INDEX appointments_contact_idx ON appointments (contact_id);
CREATE INDEX appointments_sync_idx ON appointments (sync_status) WHERE sync_status <> 'synced';

-- Base de conhecimento ----------------------------------------------------
CREATE TABLE knowledge_documents (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    filename     text NOT NULL UNIQUE,
    storage_path text NOT NULL,
    content_hash text NOT NULL,                       -- sha256 hex do conteúdo
    size_bytes   integer NOT NULL CHECK (size_bytes >= 0),
    status       text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
    error        text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE knowledge_chunks (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id uuid NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    position    integer NOT NULL CHECK (position >= 0),
    heading     text,
    content     text NOT NULL,
    embedding   vector(384) NOT NULL,                 -- multilingual-e5-small
    tsv         tsvector GENERATED ALWAYS AS (
                    to_tsvector('portuguese', coalesce(heading, '') || ' ' || content)
                ) STORED,
    UNIQUE (document_id, position)
);
CREATE INDEX knowledge_chunks_embedding_hnsw
    ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX knowledge_chunks_tsv_gin
    ON knowledge_chunks USING gin (tsv);

-- Auditoria do agente -----------------------------------------------------
CREATE TABLE agent_runs (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id        uuid REFERENCES messages(id) ON DELETE SET NULL,
    contact_id        uuid REFERENCES contacts(id) ON DELETE SET NULL,
    model             text NOT NULL,
    prompt_tokens     integer CHECK (prompt_tokens >= 0),
    completion_tokens integer CHECK (completion_tokens >= 0),
    latency_ms        integer CHECK (latency_ms >= 0),
    tool_calls        jsonb NOT NULL DEFAULT '[]'::jsonb,
    error             text,
    created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_runs_contact_idx ON agent_runs (contact_id, created_at DESC);
