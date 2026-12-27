# Encaixaí: API e worker

Agente de IA que atende clientes no WhatsApp (Evolution Go), agenda no Google Calendar e responde com base em documentos Markdown enviados pela API. O painel web fica em [`../web`](../web/README.md).

## Documentação

- [Arquitetura](docs/arquitetura.md)
- [Banco de dados](docs/banco-de-dados.md)
- [API](docs/api.md)
- [Skills do projeto](docs/skills.md)
- [Tasks](docs/tasks/README.md) e [registro de implementação](docs/implementacao/README.md)
- Integrações: [Evolution Go](docs/integracoes/evolution-go.md), [CloudAMQP](docs/integracoes/cloudamqp.md), [Google Calendar](docs/integracoes/google-calendar.md), [9router](docs/integracoes/9router.md), [Embeddings](docs/integracoes/embeddings.md)

Nomes internos (banco, filas, projeto do Docker e instância da Evolution) continuam `secretaria`: trocar exige migrar dados e reconectar o WhatsApp.

Todos os comandos abaixo rodam dentro de `api/`.

## Pré-requisitos

- Docker e Docker Compose
- Python 3.13 e [`uv`](https://docs.astral.sh/uv/)
- [9router](https://github.com/decolua/9router) rodando em `http://localhost:20128`
- Conta no [CloudAMQP](https://www.cloudamqp.com/) com uma instância criada (RabbitMQ ou LavinMQ)
- Service account do Google com o calendário compartilhado com ela

## Como subir

```bash
cp .env.example .env                 # preencha (veja abaixo)
uv sync
docker compose up -d                 # postgres, evolution-go, embeddings
uv run --env-file .env python -m src.db.create_admin   # primeiro usuário da API
```

Serviços, horários e feriados são cadastrados pelo painel ou pela API (`http://localhost:8000/docs`).

Em um banco já existente, aplique uma vez cada arquivo novo de `sql/`, em ordem. Exemplo:

```bash
docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 -d secretaria < sql/005_agent_pause.sql
docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 -d secretaria < sql/006_appointment_notices.sql
```

Em dois terminais:

```bash
uv run --env-file .env uvicorn src.api.main:create_app --factory --port 8000
uv run --env-file .env python -m src.worker.main
```

### O que preencher no `.env`

| Variável | Onde obter |
|---|---|
| `JWT_SECRET` | `openssl rand -hex 32`. Trocar encerra todos os logins |
| `COOKIE_SECURE` | `false` só em `http://localhost`; com HTTPS, `true` |
| `CORS_ORIGINS` | endereço do painel web, se houver |
| `AMQP_URL` | painel do CloudAMQP, começa com `amqps://` |
| `LLM_API_KEY`, `LLM_MODEL` | 9router |
| `STT_MODEL`, `GUARDRAIL_MODEL` | opcionais: transcrição de áudio e modelo dos guardrails (padrão: `LLM_MODEL`) |
| `ALLOWED_PHONES` | números que o agente atende, com DDI, separados por vírgula e sem espaços; `*` = todos (obrigatória) |
| `GOOGLE_CALENDAR_ID` e o arquivo `secrets/service-account.json` | [google-calendar.md](docs/integracoes/google-calendar.md) |
| `EVOLUTION_GLOBAL_API_KEY` | invente uma chave longa; o container e a API usam a mesma |

### Parear o WhatsApp

Com `AMQP_URL` já preenchida e o Evolution recriado (`docker compose up -d`), ative a licença em `http://localhost:8080`. A instância não precisa ser criada no painel: a API cria a dela, chamada `secretaria`, na primeira conexão.

Com a API no ar, faça login e chame `POST /api/v1/whatsapp/connection` com `{"phone": "55..."}`: a resposta traz o QR Code e o código, e basta usar um deles. Detalhes em [api.md](docs/api.md#whatsapp).

## Testes

```bash
uv run pytest                                                          # usa o Postgres e o TEI do compose
RUN_LIVE=1 uv run --env-file .env pytest tests/test_live_llm.py -s     # modelo real, consome cota
RUN_LIVE=1 uv run --env-file .env pytest tests/test_live_guardrails.py -s  # acertos e tempo dos guardrails
```

Os testes usam um banco próprio, `secretaria_test`, recriado a cada execução. Para rodar partes em paralelo, dê um nome a cada uma: `TEST_DB=secretaria_test_a uv run pytest tests/test_auth.py`.

## Memória

O container de embeddings usa cerca de 1,2 GB (limite de 2 GB).

## Plataforma

O `docker-compose.yml` usa a imagem de embeddings `cpu-arm64` (Apple Silicon). Em x86_64, troque por `cpu-1.10`.
