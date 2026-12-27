# API (FastAPI)

Administração do Encaixaí. Não é o webhook do WhatsApp: mensagens chegam pelo RabbitMQ.

Base: `/api/v1` para recursos; `/health` sem versão. Padrões seguem a skill [`api-design`](../.claude/skills/api-design/SKILL.md), com as exceções listadas em [skills.md](skills.md).

Autenticação: login com email e senha. Os tokens vão em cookies HttpOnly, que o navegador envia sozinho; não há header Bearer. Sem login: `401`. Públicas: login, logout, `/health/*` e `/docs`.

## Login

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | `email` e `password` | `200` com o usuário + cookies / `401` / `429` com `Retry-After` |
| `POST` | `/api/v1/auth/refresh` | Renova os cookies | `204` / `401` |
| `POST` | `/api/v1/auth/logout` | Encerra a sessão e apaga os cookies | `204` |
| `GET` | `/api/v1/auth/me` | Usuário logado | `200` / `401` |

| Cookie | Validade | Enviado em |
|---|---|---|
| `token` | 15 min (`ACCESS_TOKEN_MINUTES`) | `/api/v1` |
| `refresh_token` | 7 dias sem uso (`REFRESH_TOKEN_DAYS`) | `/api/v1/auth` |

- **No painel (`web/`):** os pedidos passam pelo API Router do Next, no mesmo caminho `/api/v1`, sem CORS. Ao receber `401`, ele chama `/auth/refresh` uma vez e repete o pedido; se falhar, mostra o login. Detalhes em [arquitetura do painel](../../web/docs/arquitetura.md).
- **Outro front-end, direto na API:** precisa estar no mesmo site (`SameSite=Strict`), enviar cookies (`credentials: "include"`) e ter o endereço em `CORS_ORIGINS`.
- `POST`, `PUT`, `PATCH` e `DELETE` vindos de outra origem recebem `403`.
- 5 erros de login em 15 min, para o mesmo email e IP, bloqueiam novas tentativas.
- Atrás de um proxy HTTPS, coloque também o endereço público da API em `CORS_ORIGINS` se o proxy não repassar `X-Forwarded-Proto`.

## Usuários (só admin)

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/users` | Lista | `200` |
| `POST` | `/api/v1/users` | Cadastra. Obrigatórios: `name`, `email`, `password` | `201` + `Location` / `409` email repetido |
| `GET` | `/api/v1/users/{id}` | Detalhe | `200` / `404` |
| `PATCH` | `/api/v1/users/{id}` | Altera só o enviado; `{"active": true}` reativa | `200` / `404` / `409` |
| `DELETE` | `/api/v1/users/{id}` | **Desativa** e encerra as sessões | `204` / `404` / `409` |

- `role`: `admin` ou `user` (padrão). Perfil comum recebe `403` nestas rotas e acessa todas as outras.
- Senha de 6 a 128 caracteres (mínimo baixado de 10 para uso local; aumentar antes de expor a API). Trocá-la encerra as sessões do usuário.
- O último admin ativo não pode ser desativado nem rebaixado.

## Documentos

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `POST` | `/api/v1/documents` | Envia um `.md` (multipart, campo `file`). Mesmo nome substitui o anterior. | `202` + `Location: /api/v1/documents/{id}` |
| `GET` | `/api/v1/documents` | Lista paginada (`page`, `per_page`), filtro `status`, ordenação `sort=-created_at` | `200` com `data` e `meta` |
| `GET` | `/api/v1/documents/{id}` | Status, erro e quantidade de chunks | `200` / `404` |
| `DELETE` | `/api/v1/documents/{id}` | Apaga arquivo em `storage/` e chunks | `204` / `404` |

### Validações (manuais)

- Extensão `.md`.
- Conteúdo UTF-8 válido.
- Tamanho máximo `KNOWLEDGE_MAX_BYTES` (padrão 512 KB). Acima disso: `413`.
- Nome sanitizado: apenas letras, números, `-`, `_` e `.`; sem barras nem `..`. Violação: `422`.
- Substituição só ocorre depois que o novo arquivo foi gravado com sucesso.

### Exemplo

```bash
curl -c cookies.txt -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" -d '{"email": "admin@empresa.com", "password": "sua-senha"}'

curl -b cookies.txt -X POST http://localhost:8000/api/v1/documents \
  -F "file=@servicos.md;type=text/markdown"
```

Resposta `202`:

```json
{
  "data": {
    "id": "3f0c2a7e-6a1b-4d7e-9c52-0e1f2a3b4c5d",
    "filename": "servicos.md",
    "status": "pending",
    "error": null
  }
}
```

`status` segue `pending → processing → ready | failed`.

Lista `200`:

```json
{
  "data": [
    { "id": "3f0c2a7e-...", "filename": "servicos.md", "status": "ready" }
  ],
  "meta": { "total": 1, "page": 1, "per_page": 20, "total_pages": 1 }
}
```

## Serviços

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/services` | Lista; filtro `active=true\|false` | `200` |
| `POST` | `/api/v1/services` | Cadastra. Obrigatórios: `name`, `duration_minutes` | `201` + `Location` / `409` nome repetido |
| `GET` | `/api/v1/services/{id}` | Detalhe | `200` / `404` |
| `PATCH` | `/api/v1/services/{id}` | Altera só o enviado; `{"active": true}` reativa | `200` / `404` / `409` |
| `DELETE` | `/api/v1/services/{id}` | **Desativa**; os agendamentos são mantidos | `204` / `404` |

```json
{ "name": "Barba", "description": "Toalha quente", "duration_minutes": 30, "price_cents": 3500 }
```

`price_cents` é em centavos. Mudar a duração não altera agendamentos já marcados.

## Horários de atendimento

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/business-hours` | Os sete dias | `200` |
| `PUT` | `/api/v1/business-hours/{weekday}` | Substitui as faixas do dia (0 = domingo). Lista vazia = fechado | `200` / `422` |

```json
{ "intervals": [{ "opens_at": "09:00", "closes_at": "12:00" }, { "opens_at": "14:00", "closes_at": "18:00" }] }
```

## Feriados

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/holidays` | Lista, com `affected_appointments` em cada um | `200` |
| `POST` | `/api/v1/holidays` | Cadastra. Obrigatórios: `date`, `name` | `201` / `409` data repetida |
| `DELETE` | `/api/v1/holidays/{id}` | Remove | `204` / `404` |
| `GET` | `/api/v1/holidays/{id}/appointments` | Agendamentos que caem no feriado, no formato da agenda | `200` / `404` |

```json
{ "date": "2026-12-24", "name": "Véspera de Natal", "repeats_yearly": true, "closed_from": "12:00" }
```

- Sem horários: fechado o dia todo. Só `closed_from`: fecha a partir dela. Só `closed_until`: abre a partir dela. Os dois: fechado nesse intervalo.
- Agendamentos já marcados **não** são cancelados; `meta.affected_appointments` diz quantos caem no período.
- Para corrigir, apagar e cadastrar de novo.

Mudanças em serviços, horários e feriados valem na mensagem seguinte, sem reiniciar o worker.

## Agendamentos

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/appointments?from=&to=` | Agenda do período, com os dois dias incluídos (até 62). Sem os cancelados | `200` |
| `GET` | `/api/v1/appointments/{id}` | Detalhe, com `history` (mudanças pela equipe, da mais nova para a mais antiga) | `200` / `404` |
| `POST` | `/api/v1/appointments` | Marca. Obrigatórios: `contact_id`, `service_id`, `starts_at`. Opcional: `attendee_name` | `201` / `409` / `503` |
| `PATCH` | `/api/v1/appointments/{id}` | Remarca. Obrigatórios: `starts_at` e `reason` (até 200 caracteres) | `200` / `404` / `409` / `503` |
| `GET` | `/api/v1/availability?date=&service_id=` | Horários livres do dia. Para remarcar, `appointment_id` no lugar de `service_id` | `200` / `503` |

```json
{ "starts_at": "2027-01-02T10:00:00-03:00", "reason": "Ano novo" }
```

- A mudança vale na hora. O cliente é avisado pelo WhatsApp depois que o Google aceita, com o motivo.
- `notice.status`: `pending`, `sent`, `failed` (recusado pelo WhatsApp), `superseded` (trocado por outra mudança) ou `skipped` (número fora de `ALLOWED_PHONES`). `notice` é `null` se a equipe não mexeu.
- `409`: horário ocupado, fechado, no passado ou igual ao atual. `503`: Google fora do ar ou não configurado.
- Não há rota para cancelar; o cliente cancela pelo agente.

## Clientes

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/contacts?page=&per_page=&q=` | Lista. `q` busca no nome e no telefone | `200` |
| `GET` | `/api/v1/contacts/{id}` | Detalhe, com `notes` e `appointments` | `200` / `404` |
| `PATCH` | `/api/v1/contacts/{id}` | Altera `name` e `notes`; `null` apaga | `200` / `404` |

- O cliente entra quando escreve no WhatsApp; não há cadastro manual.
- Nome editado não é trocado pelo do WhatsApp. Apagado, volta a ser.
- `notes` é interno: não vai para o agente nem para o cliente.

## WhatsApp

Qualquer usuário logado. Respostas com `Cache-Control: no-store`.

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/whatsapp` | Situação, com o QR Code e o código atuais | `200` |
| `POST` | `/api/v1/whatsapp/connection` | Gera QR Code e código. `phone` (DDI + DDD) é opcional: sem ele, só o QR Code | `200` / `409` já conectado |
| `DELETE` | `/api/v1/whatsapp/connection` | Desconecta, ou cancela a espera | `204` |

A instância na Evolution é criada pela API na primeira conexão, e de novo se for apagada. Nada a configurar além de `EVOLUTION_GLOBAL_API_KEY`.

```json
{ "data": { "status": "waiting", "name": null, "qr_code": "data:image/png;base64,...", "pairing_code": "ABCD-1234", "expires_at": "2026-12-23T18:30:00+00:00" } }
```

- `status`: `disconnected`, `waiting` ou `connected`.
- O cliente usa o QR Code **ou** o código. Os dois valem até `expires_at` (2 minutos).
- Consultar o `GET` a cada 3 s e mostrar sempre os dois valores recebidos: o QR Code muda sozinho e o código pode mudar.
- `pairing_code: null` com `phone` enviado: o código falhou e o QR Code continua valendo. Chamar o `POST` de novo tenta outro.
- `qr_code: null` em `waiting`: ainda gerando.
- O pedido em aberto fica na memória da API: some ao reiniciá-la, e pressupõe um processo só.
- Evolution fora do ar: `503`.

## Conversas

Qualquer usuário logado.

| Método | Rota | Descrição | Resposta |
|---|---|---|---|
| `GET` | `/api/v1/conversations` | Lista, da mais recente. `q` (nome ou telefone), `filter` (`paused` ou `blocked`), `page`, `per_page` | `200` |
| `GET` | `/api/v1/conversations/{id}` | Contato, situação do agente e próximos agendamentos | `200` / `404` |
| `GET` | `/api/v1/conversations/{id}/messages` | Mensagens, da mais nova para a mais antiga | `200` / `404` |
| `PATCH` | `/api/v1/conversations/{id}` | `{"agent_active": false}` para o agente; `true` volta | `200` / `404` |

- `agent`: `active`, `paused_at` e `paused_by`. Repetir o mesmo valor não dá erro nem troca quem parou.
- `author` de cada mensagem: `customer`, `agent` ou `team` (equipe, pelo celular).
- Uma resposta que o agente já estava escrevendo ainda sai depois da parada.

## Health

Sem versão, sem envelope de `data`.

| Método | Rota | Verifica |
|---|---|---|
| `GET` | `/health/live` | processo no ar (sem dependências) |
| `GET` | `/health/ready` | Postgres, RabbitMQ (CloudAMQP), TEI e 9router |

`/health/ready` devolve `ok` ou `erro` por dependência, sem URLs completas nem segredos. Com alguma dependência fora: `503`.

## Erros

Formato único para todas as rotas:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed",
    "details": [
      { "field": "file", "message": "Extensão deve ser .md", "code": "invalid_format" }
    ]
  }
}
```

| HTTP | `code` | Uso |
|---|---|---|
| `400` | `invalid_request` | corpo ou multipart malformado |
| `401` | `unauthorized` | sem login, sessão encerrada ou senha errada |
| `403` | `forbidden` | perfil sem acesso ou origem não permitida |
| `404` | `not_found` | recurso inexistente |
| `409` | `conflict` | nome de serviço, data de feriado ou email repetidos; último admin; WhatsApp já conectado; horário indisponível |
| `413` | `payload_too_large` | arquivo acima do limite |
| `422` | `validation_error` | validação manual falhou (`details` por campo) |
| `429` | `rate_limited` | tentativas de login demais |
| `500` | `internal_error` | falha inesperada; sem detalhe ao cliente |
| `503` | `unavailable` | dependência indisponível (ver `/health/ready`), inclusive a Evolution e o Google |

## Fora da v1

- **Rate limiting:** só no login. Motivo: API de uso administrativo, com um operador. Revisar antes de expor a rede pública.
- **Cursor pagination:** não aplicada. A lista de documentos é pequena; paginação por offset atende.
- **Versionamento por cabeçalho:** não usado; `/api/v1` basta.
