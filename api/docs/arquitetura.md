# Arquitetura

## Visão geral

```mermaid
flowchart LR
  C[Cliente WhatsApp] --> E[Evolution Go]
  E -- "publica <instanceId>.message" --> R[(RabbitMQ CloudAMQP)]
  R -- consome --> W[Worker Python]
  W --> G[LangGraph]
  G -- chat / STT --> N[9router local]
  G -- embeddings --> T[TEI embeddings]
  G --> DB[(PostgreSQL + pgvector)]
  G --> GC[Google Calendar]
  G -- "POST /send/text" --> E
  A[Você] -- "POST /api/v1/documents" --> API[FastAPI]
  API --> S[(storage/*.md)]
  API -- "knowledge.ingest" --> R
  R --> W
  W -- chunks --> DB
```

## Componentes

| Componente | Onde roda | Papel |
|---|---|---|
| Evolution Go | Docker local | Conecta ao WhatsApp e publica eventos no RabbitMQ |
| RabbitMQ | CloudAMQP | Transporte de eventos e tarefas |
| Worker | Processo Python | Consome filas, roda o agente, envia respostas |
| FastAPI | Processo Python | Administração: login, usuários, documentos, serviços, horários, feriados, conexão do WhatsApp, conversas e health |
| LangGraph | Dentro do worker | Fluxo do agente, estado em `checkpoints` do Postgres |
| PostgreSQL 16 + pgvector | Docker local | Dados de negócio, histórico, vetores e checkpoints |
| 9router | Máquina (fora do Docker) | Claude para o agente e STT para áudio |
| TEI | Docker local | Embeddings `multilingual-e5-small` |
| `storage/` | Disco, volume compartilhado | Arquivos `.md` originais da base de conhecimento |

## Filas

| Fila | Produtor | Consumidor | Conteúdo |
|---|---|---|---|
| `<instanceId>.message` | Evolution Go | worker | mensagem recebida (texto ou áudio) |
| `<instanceId>.connected` | Evolution Go | worker | status de conexão |
| `<instanceId>.loggedout` | Evolution Go | worker | aviso de desconexão |
| `calendar.sync` | API e worker | worker | o que a equipe marcou ou mudou no painel; retentativa de criação, alteração ou cancelamento no Google |
| `knowledge.ingest` | API | worker | ingestão de um documento |
| `secretaria.retry.<s>` | worker | (TTL) | espera de 10, 60, 300 ou 1800 s; volta sozinha à fila de origem |
| `secretaria.dlq` | worker | ninguém | tentativas esgotadas ou mensagem inválida, para inspeção manual |

`<instanceId>` é o id da instância `secretaria`, criada pela API. O worker (`src/worker/instance.py`) o descobre na Evolution e acompanha a troca.

Nomes em minúsculas, como o Evolution Go gera. Todas são `quorum`. Retentativa e dead-letter são feitos pela aplicação (`src/messaging/rabbitmq.py`), sem policy. Limites: 4 tentativas para mensagens, 8 para o Google e 5 para ingestão.

Inscrição do Evolution: somente `MESSAGE` e `CONNECTION`, para não acumular eventos sem consumidor.

## Fluxo de um turno

1. Worker recebe `<instanceId>.message` e ignora se `IsGroup`, número fora de `ALLOWED_PHONES` ou `IsFromMe` (exceto em conversa parada, ver abaixo).
2. Grava em `messages` com `wa_message_id` único (idempotência: redelivery não duplica).
3. Espera `DEBOUNCE_SECONDS` e adquire lock por contato (advisory lock). Mensagens pendentes do mesmo contato viram um único turno.
4. Se for áudio, transcreve via 9router (STT).
5. Guardrails classificam a mensagem (ver abaixo). O que é barrado recebe um aviso fixo e não passa pelo agente.
6. LangGraph executa com `thread_id` = `contacts.id`. Tools: consultar disponibilidade, criar, remarcar, cancelar, buscar conhecimento. Consultas de disponibilidade de turnos anteriores chegam ao modelo como vencidas, para ele consultar de novo. Se a resposta oferecer horários sem consulta no turno, ela é descartada e refeita antes do envio.
7. A resposta é verificada, espera o tempo de digitação (ver abaixo) e sai por `POST /send/text` do Evolution Go.
8. Registra `agent_runs` com modelo, tokens, latência, tool calls e categoria do guardrail.

## Digitação

O "digitando" começa quando o agente começa a trabalhar e é renovado a cada 8 s, até o envio. A mensagem sai entre `TYPING_MIN_SECONDS` (5) e `TYPING_MAX_SECONDS` (15), conforme o tamanho; o tempo do modelo já conta. Vale para respostas e avisos. Falha no "digitando" não impede o envio.

## Agente parado

Vale por conversa, enquanto `contacts.agent_paused_at` estiver preenchido. A checagem fica dentro da trava do contato.

- **Cliente escreve:** a mensagem é gravada como `ignored` e `unread_by_agent`; áudio é transcrito. Não há resposta, "digitando", leitura nem pedido de desculpas por falha.
- **Equipe escreve pelo celular:** gravada com `by_team`. Só para contato que já existe e está parado.
- **Continua saindo:** a confirmação do Google e uma resposta que já estava sendo escrita.
- **Na volta:** nada antigo é respondido. A próxima mensagem do cliente chega ao agente com um resumo das últimas 20 mensagens (até 3.500 caracteres). A parte do cliente passa antes pelos guardrails; se for barrada, fica de fora.

## Guardrails

Em `src/agent/guardrails.py`. Regras primeiro (tamanho e injection óbvia); depois, uma chamada ao modelo (`GUARDRAIL_MODEL` ou `LLM_MODEL`).

| Categoria | Resposta | Passa pelo agente |
|---|---|---|
| `ok`, inclusive palavrão que não ofende ninguém | normal | sim |
| `offense` com pedido | pedido de respeito + atendimento | sim |
| `offense` sem pedido | pedido de respeito + oferta de ajuda | não |
| `threat` | mensagem neutra e firme | não |
| `injection` | só ajuda com agendamentos e dúvidas da empresa | não |
| `too_long` (mais de 4.000 caracteres) | pede para resumir | não |
| `output` | resposta do agente trocada por uma segura, com o resultado real da ação | — |

- Só avisa: a conversa não é parada, e o dono não recebe alerta. Consulta: `select created_at, guardrail from agent_runs where guardrail is not null`.
- Classificador fora do ar, resposta inválida ou mais de 8 s: valem só as regras e o atendimento segue.
- Nenhum filtro pega tudo. O limite real está no código: cada cliente só alcança os próprios agendamentos.

## Agendamento

1. Valida disponibilidade: `business_hours` menos `holidays`, `appointments` ativos e freebusy do Google.
2. Grava `appointments` com `sync_status='pending'`. A constraint de exclusão impede sobreposição.
3. Cria o evento no Google com id = `appointment.id.hex`. Repetir a chamada não duplica (409 conta como sucesso).
4. Em sucesso: `sync_status='synced'` e confirmação ao cliente.
5. Em falha: `sync_status='failed'`, publica em `calendar.sync` com backoff. Cliente recebe "estou confirmando" até o sync.

Pelo painel, a API confere e grava o agendamento junto com um aviso em `appointment_notices`, e publica em `calendar.sync`. O worker leva ao Google e só então envia o aviso, de texto fixo e com o motivo (`src/worker/notices.py`). Se houve outra mudança antes, sai só o último. Com a fila fora do ar, a mudança fica gravada e a conferência periódica do worker a retoma. O agente recebe o aviso no turno seguinte.

Remarcar aplica patch no evento; cancelar apaga o evento e marca `status='cancelled'`.

## Base de conhecimento

1. `POST /api/v1/documents` valida (extensão, UTF-8, tamanho, nome) e grava em `storage/knowledge/<nome>.md`.
2. Registra `knowledge_documents` com `status='pending'` e publica em `knowledge.ingest`. Responde 202.
3. Worker divide por títulos, gera embeddings com prefixo `passage: `, grava `knowledge_chunks` numa transação e marca `ready`.
4. Busca: vetor (HNSW) e texto (`tsvector` portuguese) combinados com RRF. Consultas usam prefixo `query: `.
5. Substituição troca os chunks numa transação. Mesmo `content_hash` não reprocessa.

## Login da API

1. `POST /auth/login` confere a senha (Argon2id) e cria uma linha em `auth_sessions`.
2. Os dois tokens são JWT HS256 com `typ` diferente e vão em cookies HttpOnly.
3. Cada pedido confere assinatura, sessão e usuário no banco: logout, desativação e troca de perfil valem na hora.
4. O `refresh_token` muda a cada uso. Se um antigo reaparecer, a sessão é encerrada. Até 10 s após a troca é tolerado (duas abas).
5. A origem do pedido é conferida num ponto único (`check_origin`), válido para toda rota que altera dados.

O contador de tentativas de login fica em memória: zera ao reiniciar e não é compartilhado entre processos.

## Logs

- JSON em stdout (`structlog`), campos: `timestamp`, `level`, `event`, `correlation_id`, `component`, `contact_phone_masked`.
- `correlation_id` = `wa_message_id` no turno e `document_id` na ingestão.
- Nunca registrar token, base64 de mídia, `AMQP_URL` nem o conteúdo completo de mensagens em nível INFO.

## Riscos conhecidos

- **Perda de evento no Evolution:** se a publicação falhar 3 vezes, o evento some (só fica no log dele). Mitigação: monitorar o log e a contagem de filas.
- **Tamanho de mensagem:** áudio em base64 pode ficar grande no RabbitMQ. Ver [cloudamqp.md](integracoes/cloudamqp.md).
- **Dados de terceiros:** mensagens e áudios passam pelo CloudAMQP.
