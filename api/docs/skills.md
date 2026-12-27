# Skills do projeto

As skills ficam em `.claude/skills/`, que são links para `.agents/skills/`. Este documento diz quando cada uma se aplica, o que foi adotado e onde o projeto diverge.

**Precedência:** [`CLAUDE.md`](../CLAUDE.md) vence qualquer skill. Quando a skill sugerir outra coisa, segue-se o `CLAUDE.md` e o desvio fica registrado aqui.

## `api-design`

- **Arquivo:** `.claude/skills/api-design/SKILL.md`
- **Usar em:** T04 (fundação), T07 (rotas de documentos), T16 a T18 (serviços, horários e feriados), T10 (cliente Evolution Go, para os erros).
- **Cobre:** nomes de rota (plural, kebab-case, sem verbo), códigos HTTP, envelope `data`/`meta`/`links`, erros com `code`/`message`/`details`, paginação, filtros, versionamento e rate limit.

### Adotado

- Prefixo `/api/v1` para recursos; `/health` sem versão.
- Envelope `{ "data": ... }` e `meta` na lista.
- Erros em `{ "error": { "code", "message", "details" } }` para todas as rotas.
- `POST` com `202` e `Location` (upload assíncrono); `DELETE` com `204`.
- Paginação por offset (`page`, `per_page`), ordenação `sort=-created_at`.

### Desvios

- **Rate limiting:** só no login. A skill sugere limites por tier, mas a API é administrativa e tem um operador. Registrado em [api.md](api.md#fora-da-v1).
- **Cursor pagination:** não usada; a lista de documentos é pequena.
- **Exemplos:** a skill mostra TypeScript, Django e Go. Só o padrão de resposta e de erro se aplica aqui.

- **Bearer:** não usado. Os tokens vão em cookies HttpOnly, por decisão do projeto.

## `fastapi-pro`

- **Arquivo:** `.claude/skills/fastapi-pro/SKILL.md`
- **Usar em:** T04 a T08, T11 a T14 (FastAPI, `lifespan`, dependências, async, testes).
- **Cobre:** FastAPI async, SQLAlchemy 2.0 async, Pydantic v2, pytest-asyncio, `structlog`, health checks, integração com RabbitMQ.

### Adotado

- Async em todo o caminho de I/O.
- `lifespan` para abrir e fechar conexões (RabbitMQ, banco, cliente HTTP).
- Dependências para o usuário logado (`require_user`, `require_admin`) e para a origem do pedido.
- `structlog` em JSON, como no `CLAUDE.md`.
- `pytest-asyncio` com `asyncio_mode = "auto"` (já no `pyproject.toml`).
- Health checks separados em `live` e `ready`.

### Conflitos e desvios

| Tema | A skill sugere | O projeto decide | Motivo |
|---|---|---|---|
| Validação | Pydantic para validar entrada | Validação manual; Pydantic só como base do FastAPI | `CLAUDE.md` exige validação própria |
| Driver | `asyncpg` | `psycopg` | o checkpointer do LangGraph usa `psycopg` |
| Migrações | Alembic | SQL versionado em `sql/` | schema definido nos arquivos de `sql/`, aplicados em ordem |
| Filas | Celery, Dramatiq, Kafka, Redis Pub/Sub | RabbitMQ (CloudAMQP) com `aio-pika` | filas definidas em `docs/arquitetura.md` |
| Cache | Redis | não usado na v1 | sem necessidade identificada |
| Recurso citado | `resources/implementation-playbook.md` | não existe em `.agents/skills/fastapi-pro/` | só o `SKILL.md` está disponível |

## Como as skills aparecem nas tasks

Cada task lista as skills que usa em **Skills**. Na implementação, o registro diz se a skill foi aplicada e, quando houve desvio, qual.
