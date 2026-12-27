# Google Calendar

Única agenda do sistema: um profissional, um calendário. Todo agendamento precisa existir nela.

## Autenticação

- **Service account** do Google Cloud, com a API do Google Calendar habilitada.
- Escopo: `https://www.googleapis.com/auth/calendar`.
- Compartilhar o calendário do profissional com o e-mail da service account, com permissão de *fazer alterações nos eventos*.
- Arquivo JSON em `GOOGLE_SERVICE_ACCOUNT_FILE` (ex.: `./secrets/service-account.json`). `secrets/` fica no `.gitignore`.
- Chamadas REST com `httpx`; `google-auth` só obtém o token.
- Não usar OAuth de usuário: o sistema roda sem interação.

## Variáveis

| Variável | Exemplo |
|---|---|
| `GOOGLE_CALENDAR_ID` | ID da agenda, em "Integrar agenda". Não usar `primary`: seria a agenda da service account |
| `GOOGLE_SERVICE_ACCOUNT_FILE` | `./secrets/service-account.json` |
| `GOOGLE_CALENDAR_TIMEZONE` | `America/Sao_Paulo` |

## Criar evento

- `events.insert` com `id = appointment.id.hex`.
- Id do evento aceita apenas `a-v` e `0-9` com 5–1024 caracteres. UUID em hex (`0–9a–f`) atende.
- Repetir a chamada com o mesmo id retorna `409`: tratar como sucesso.
- `google_event_id` em `appointments` recebe o mesmo valor após o sucesso.

## Disponibilidade

- `POST calendars/{id}/freeBusy` com `timeMin` e `timeMax`. Devolve intervalos ocupados que não estão no banco (compromissos criados direto no Google).
- Combinar com `business_hours` e com `appointments` (`status='scheduled'`) antes de propor um horário.

## Remarcar e cancelar

- Remarcar: `events.patch` com novo `start` e `end`; atualizar `starts_at`/`ends_at`. Se o patch falhar, `sync_status='failed'` e retentativa em `calendar.sync`.
- Cancelar: `events.delete` e `status='cancelled'`. `404` ao apagar é sucesso (já removido).

## Sincronização

| Estado | Significado | Cliente |
|---|---|---|
| `pending` | gravado no banco, Google ainda não | "estou confirmando" |
| `synced` | evento criado | confirmado |
| `failed` | erro no Google, retentativa agendada | "estou confirmando" |

Retentativa: backoff exponencial, até 8 tentativas (`sync_attempts`). Após o limite, `failed` permanente e aviso ao profissional (fora da v1 até definir o canal de aviso).

## Erros

| Código | Ação |
|---|---|
| `409` na criação | sucesso (evento já existe) |
| `404` no delete | sucesso (já removido) |
| `403` | permissão do calendário: revisar compartilhamento |
| `429`, `5xx` | retentar com backoff |
| `400` | dado inválido: não retentar, marcar `failed` |

## Fuso

Gravar tudo em `timestamptz`. Enviar ao Google com o fuso do negócio (`GOOGLE_CALENDAR_TIMEZONE`) e converter ao exibir ao cliente.

## Conteúdo do evento

- Título: `<serviço> - <nome do contato>`.
- Descrição: `WhatsApp: <telefone>` e, se o atendimento for para outra pessoa, `Observação: atendimento para <nome>`.
