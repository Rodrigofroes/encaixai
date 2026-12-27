# Encaixaí: API e worker

Agente de IA, single-tenant e focado no básico funcional. Atende clientes pelo WhatsApp, agenda no Google Calendar e responde com base numa base de conhecimento em Markdown enviada pela API.

## Stack

- **Linguagem / Runtime:** Python 3.13 (`uv`, ver `.python-version`)
- **API:** FastAPI + Pydantic v2 (apenas como base do FastAPI)
- **Validação:** funções de validação próprias, sem bibliotecas externas de validação
- **Arquitetura:** MVC + DAO (controllers → services → DAOs)
- **Orquestração do agente:** LangGraph + `langgraph-checkpoint-postgres`
- **Banco:** PostgreSQL 16 + pgvector (HNSW) + `tsvector` GIN (busca híbrida com RRF)
- **ORM / driver:** SQLAlchemy 2.0 async + `psycopg` (único driver; o checkpointer do LangGraph exige `psycopg`)
- **Filas:** RabbitMQ hospedado no **CloudAMQP** (`aio-pika`)
- **Mensageria WhatsApp:** Evolution Go (publica eventos direto no RabbitMQ)
- **LLM e STT:** Claude via **9router** (instalado na máquina, fora do Docker)
- **Embeddings:** `intfloat/multilingual-e5-small` (Hugging Face) via Text Embeddings Inference, container local
- **Agenda:** Google Calendar API (service account)
- **Logs:** `structlog`, JSON em stdout
- **Testes:** `pytest` + `pytest-asyncio`

## Regras de negócio

- **Todo agendamento vai para o Google Calendar.** O registro é gravado em `appointments` com `sync_status='pending'` e o evento é criado com id = `appointment.id.hex`. Falha no Google gera retentativa em `calendar.sync`; o cliente só recebe confirmação após o sync.
- Um profissional, um calendário.
- Base de conhecimento enviada pela API (`POST /api/v1/documents`) e guardada em `storage/`. Documentação técnica fica em `docs/` e **não** é indexada pelo agente.
- Horários de atendimento, serviços, durações e preços ficam só no banco (`business_hours`, `services`) e são alterados pela API. Os `.md` de conhecimento trazem apenas detalhes e não repetem esses dados.
- Feriados (`holidays`) fecham o dia todo ou parte dele e podem repetir todo ano. Não cancelam agendamentos já marcados.
- Pelo painel, qualquer usuário logado marca e remarca (motivo obrigatório); não há cancelar. O cliente é avisado uma vez, depois do sync, com texto fixo de `src/worker/notices.py`, repetido em `../web/src/lib/notice.ts`: mudar os dois juntos.
- Clientes são os `contacts`, criados quando escrevem no WhatsApp; não há cadastro manual. `contacts.notes` é interno e nunca vai para o agente.
- Toda mensagem ao cliente passa pelo tempo de digitação (`src/worker/typing.py`), de 5 a 15 s.
- Guardrails (`src/agent/guardrails.py`) barram ofensa sem pedido, ameaça e prompt injection só com aviso, sem pausar o contato. Palavrão que não ofende ninguém é atendido. O texto barrado não vai para o log nem para a memória do agente.
- Atendimento para outra pessoa: nome em `appointments.attendee_name` e na observação do evento; o título não muda.
- API com login por email e senha: JWT em cookies HttpOnly (`token` e `refresh_token`), sem Bearer e sem chave fixa. Toda rota nova exige `require_user`; usuários são geridos só por `admin`. Só o admin troca senhas. Trocar a senha ou desativar o usuário encerra todas as sessões dele.
- Mensagens de grupos são ignoradas. As do próprio número (`IsFromMe`) também, exceto em conversa parada: ali são gravadas como resposta da equipe (`by_team`).
- Parar o agente vale por conversa (`contacts.agent_paused_at`), por qualquer usuário logado, e só volta pela API. Parado, ele grava e não responde; a equipe escreve pelo celular. Na volta, não responde o que ficou para trás: recebe um resumo na próxima mensagem do cliente. A confirmação do Google continua saindo.
- A instância da Evolution é criada e gerenciada pela API, sempre com o nome `secretaria`. Id e token nunca vão para o `.env` nem para o banco: API e worker a acham pelo nome, com a chave global.
- O WhatsApp é conectado pela API (`/api/v1/whatsapp`), com QR Code e código juntos. Os dois valem como senha: nunca em log nem no banco. Não interromper um ciclo de QR Codes em andamento (ver `docs/integracoes/evolution-go.md`).
- `ALLOWED_PHONES` limita quem o agente atende; os demais são descartados sem gravar nada. `*` = todos; vazio = o worker não sobe.
- Áudio é transcrito antes de chegar ao agente.
- Lembretes automáticos e transferência para humano ficam fora da v1.

## Estrutura de Pastas

```text
api/
├── docs/                         documentação técnica (não é base de conhecimento)
│   ├── arquitetura.md
│   ├── banco-de-dados.md
│   ├── api.md
│   ├── skills.md                 skills do projeto e precedência sobre este arquivo
│   ├── tasks/                    uma task por etapa (T00–T50) e índice
│   ├── implementacao/            registro do que foi feito por task
│   ├── integracoes/
│   │   ├── evolution-go.md
│   │   ├── cloudamqp.md
│   │   ├── google-calendar.md
│   │   ├── 9router.md
│   │   └── embeddings.md
│   └── referencias/
│       └── evolution-llms.txt    índice oficial da Evolution (llms.txt)
├── .claude/skills/               skills: api-design, fastapi-pro (links para .agents/skills/)
├── storage/                      .md de conhecimento enviados pela API (ignorado no git)
├── sql/
│   ├── 001_init.sql
│   ├── 002_holidays.sql
│   ├── 003_attendee_guardrail.sql
│   ├── 004_users_sessions.sql
│   ├── 005_agent_pause.sql
│   └── 006_appointment_notices.sql
├── infra/
│   └── postgres/
│       └── 01-evogo-databases.sql
├── src/
│   ├── api/                      FastAPI: rotas e controllers
│   ├── db/                       base, sessão, models, DAOs, busca híbrida
│   ├── services/                 regras de login, usuários, documentos, catálogo, feriados, agendamento, agenda do painel, clientes, conexão do WhatsApp e conversas
│   ├── ingest/                   leitura e divisão dos .md
│   ├── worker/                   consumidores RabbitMQ
│   ├── tools/                    Google Calendar
│   ├── messaging/                Evolution Go e RabbitMQ
│   ├── llm/                      9router e embeddings
│   └── agent/                    state e graph do LangGraph, prompt, tools e guardrails
├── tests/
├── docker-compose.yml
├── .env.example
└── pyproject.toml
```

## Convenções

- O produto se chama **Encaixaí**. Nomes internos (banco, filas, projeto do Docker e instância da Evolution) continuam `secretaria`: trocar exige migrar dados e reconectar o WhatsApp.
- Esta pasta (`api/`) tem tudo da API e do worker, inclusive documentação e skills. O frontend fica em `../web/`. Os caminhos deste arquivo são relativos a `api/`.
- Configuração apenas por variáveis de ambiente (`.env`, nunca versionado).
- Segredos (`AMQP_URL`, chaves de API, service account) não aparecem em logs nem em payloads de resposta.
- Logs de aplicação não vão para o banco. Cada evento traz `correlation_id` (= `wa_message_id`), telefone mascarado e sem base64.
- Antes de integrar com a Evolution Go, consultar `docs/integracoes/evolution-go.md`; as divergências entre a documentação oficial e o código estão registradas lá.
- Rotas seguem `/api/v1` e o formato de erro de `docs/api.md`.

## Comandos

Dentro de `api/`:

```bash
uv run pytest
uv run --env-file .env uvicorn src.api.main:create_app --factory
uv run --env-file .env python -m src.worker.main
uv run --env-file .env python -m src.db.create_admin
```

## Skills

Skills do projeto em `.claude/skills/` (links para `.agents/skills/`):

- `api-design`: nomes de rota, códigos HTTP, envelope, paginação, erros.
- `fastapi-pro`: FastAPI async, SQLAlchemy 2.0, testes com pytest-asyncio.

Precedência: **este arquivo vence a skill**. Onde elas divergirem (validação com Pydantic, driver, migrações), vale o que está aqui. Detalhes e conflitos em [docs/skills.md](docs/skills.md).

## Tasks e implementação

- Cada etapa é uma task em [docs/tasks/](docs/tasks/): nome, descrição, modelo usado, hora de início, hora de fim e check.
- O que foi feito, como, erros e correções ficam em [docs/implementacao/](docs/implementacao/), um arquivo por task, com o mesmo código (`TNN`).
- Ao iniciar uma task: preencher modelo e hora de início. Ao concluir: hora de fim e `[x]` só com os critérios verificados.
- Horários no fuso de Brasília (`America/Sao_Paulo`), com `date` na hora de registrar.
