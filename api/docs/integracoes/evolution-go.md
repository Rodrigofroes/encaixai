# Integração com Evolution Go

Fontes: documentação oficial em `https://docs.evolutionfoundation.com.br/evolution-go/` (índice em [../referencias/evolution-llms.txt](../referencias/evolution-llms.txt)) e o código do repositório `EvolutionAPI/evolution-go` (`pkg/routes`, `pkg/middleware`, `pkg/events/rabbitmq`, `pkg/whatsmeow/service`).

> **Status:** licença, conexão ao broker, `/instance/status` e `/instance/all` validados. Eventos e envio ainda não, pois a instância não está pareada.

## Subida e licença

- Container `evoapicloud/evolution-go` no `docker-compose.yml`, porta `8080`.
- Primeiro acesso exige ativação da licença (Magic Link).
- Variáveis relevantes: `GLOBAL_API_KEY`, `CLIENT_NAME`, `POSTGRES_AUTH_DB`, `POSTGRES_USERS_DB`, `DATABASE_SAVE_MESSAGES=false`, `WEBHOOK_FILES=true`, `CONNECT_ON_STARTUP=true`, `AMQP_URL`, `AMQP_GLOBAL_ENABLED=false`.

## Autenticação

| Rota | Chave no header `apikey` |
|---|---|
| `POST /instance/create` | `GLOBAL_API_KEY` (admin) |
| `POST /instance/connect`, `/send/*`, `/message/*`, `/group/*`, etc. | **token da instância** (código do repositório) |

> **Divergência:** a documentação oficial lista a chave global em `/instance/connect` e envia `instanceId` como header. O código de `pkg/middleware/auth_middleware.go` autentica essas rotas com o token da instância (`GetInstanceByToken`) e não lê `instanceId`. Implementar pelo código; confirmar no ambiente.

Erros de autenticação do middleware têm o corpo `{"error": "not authorized"}`, não o envelope `{"success": false, "error": {...}}` da documentação.

## Criar instância

`POST /instance/create`, header `apikey: <GLOBAL_API_KEY>`:

```json
{
  "name": "secretaria",
  "token": "<uuid>",
  "advancedSettings": { "ignoreGroups": true, "ignoreStatus": true, "readMessages": false }
}
```

O `token` é obrigatório e é a credencial das demais rotas.

### Quem cria e quem usa

A API cria a instância no primeiro `POST /api/v1/whatsapp/connection`. O id e o token não ficam no `.env` nem no banco: a API e o worker acham a instância pelo nome `secretaria` em `GET /instance/all`, com a chave global.

- Consultar a situação nunca cria. Sem instância, a resposta é `disconnected`.
- Instância apagada na Evolution: a próxima conexão cria outra. O token antigo passa a responder `401`, e o cliente procura a instância de novo.
- O worker consulta a cada 10 s e troca de filas quando o id muda. Evolution fora do ar não encerra o consumo.
- Não renomear a instância no painel: a API criaria outra.
- As filas de uma instância apagada continuam no broker e podem ser removidas pelo painel do CloudAMQP.

## Conectar e parear

`POST /instance/connect`, header `apikey: <token da instância>`:

```json
{
  "subscribe": ["MESSAGE", "CONNECTION"],
  "immediate": true,
  "rabbitmqEnable": "enabled"
}
```

- Sem `webhookUrl`: a entrega é só pelo RabbitMQ.
- Pareamento por QR Code (evento `QRCode`, campo `data.qrcode` em base64 PNG) ou por código, enviando `phone` com DDI+DDD+número.
- Sequência de sucesso: `PairSuccess` → `Connected` → `OfflineSyncCompleted`.

### Pela API do projeto

`src/services/whatsapp.py`, rotas em [api.md](../api.md#whatsapp). Comportamento da versão 0.7.3, lido no código e medido no ambiente:

| Rota | Cuidado |
|---|---|
| `GET /instance/status` | `data.Connected` = socket aberto; `data.LoggedIn` = pareado. Conectado de verdade só com os dois |
| `GET /instance/qr` | Sem sessão ativa, ou já pareado, **abre outra sessão**. `400` = ainda não há QR Code |
| `POST /instance/pair` | Só depois que o QR Code existe, na mesma sessão. Cada chamada gera outro código: sem retentativa |
| `DELETE /instance/logout` | Só com o número pareado |
| `POST /instance/connect` | Com a sessão já aberta, só atualiza eventos e RabbitMQ |
| `POST /instance/reconnect` | Única forma de recuperar a sessão parada depois do fim do ciclo |

- O ciclo dura 120 s: o primeiro QR Code vale 60 s e os três seguintes, 20 s. No fim, a Evolution pode começar outro ciclo sozinha, com outra sessão; o código anterior deixa de valer.
- **Não interromper um ciclo em andamento** (`logout` ou `reconnect`): o ciclo antigo continua gravando QR Codes inválidos por cima dos novos e, no fim, derruba a sessão nova.
- `data.code` é `referência,chaves`. As chaves só mudam com a sessão: é assim que a API percebe a troca e gera outro código.

### Pelo painel

Desnecessário: a API já faz tudo isto. Serve só para conferência.

1. Abrir `http://localhost:8080/manager` e entrar com `EVOLUTION_GLOBAL_API_KEY`.
2. Na instância, clicar em **Conectar**.
3. Eventos: `MESSAGE` e `CONNECTION`. URL do Webhook e Número: vazios.
4. **Produtores de Eventos** → RabbitMQ: **Habilitado**. WebSocket e NATS: Padrão.
5. **Ignore Groups** e **Ignore Status**: ligados. **Read Messages**: desligado (o worker já marca como lida).
6. Ler o QR Code no WhatsApp, em Dispositivos conectados.

> Parear só quando o worker puder rodar: sem ele as mensagens se acumulam na fila e são respondidas todas de uma vez depois.

## RabbitMQ

Quando `rabbitmqEnable` é `enabled`, o Evolution publica cada evento inscrito em uma fila nomeada:

```text
<instanceId>.<evento em minúsculas>
ex.: 249aad2e-68f9-464f-bc84-aca560c38f0e.message
     249aad2e-68f9-464f-bc84-aca560c38f0e.connected
     249aad2e-68f9-464f-bc84-aca560c38f0e.loggedout
```

- O Evolution declara a fila com `durable`, `x-queue-type=quorum` e `x-ha-policy=all`. Se a fila já existir com outros argumentos, a declaração falha (`PRECONDITION_FAILED`). Declare as nossas com os mesmos argumentos.
- Mensagens são publicadas com `DeliveryMode: Persistent` e confirmação de publicação.
- Em caso de falha, o Evolution tenta 3 vezes com espera crescente. Depois disso loga o erro e descarta o evento.
- `AMQP_SPECIFIC_EVENTS` (fila global por evento) existe, mas não usamos: a fila por instância já basta.
- `AMQP_URL` precisa começar com `amqp://` ou `amqps://`.

## Envelope

Todo evento tem o formato:

```json
{
  "event": "Message",
  "data": { "...": "..." },
  "instanceId": "249aad2e-68f9-464f-bc84-aca560c38f0e",
  "instanceToken": "2ef79c34-b6e1-4969-9e37-12b3d3a9d1062"
}
```

Nunca registrar `instanceToken` em log.

## Evento `Message` (texto)

Campos úteis:

| Campo | Uso |
|---|---|
| `data.Info.ID` | `wa_message_id` (chave de idempotência) |
| `data.Info.Chat` | JID do chat (`5511...@s.whatsapp.net`) |
| `data.Info.Sender` / `SenderAlt` | remetente; `SenderAlt` pode ser LID (`@lid`) |
| `data.Info.IsFromMe` | `true` = mensagem da própria instância: só interessa em conversa parada. Em chat `@lid`, o número do cliente vem em `RecipientAlt` |
| `data.Info.IsGroup` | `true` = grupo: ignorar |
| `data.Info.PushName` | nome exibido do cliente |
| `data.Info.Timestamp` | ISO 8601 com offset |
| `data.Info.Type` / `MediaType` | `text` ou `media`; `audio`, `image`, `video`, `document` |
| `data.Message.conversation` | texto simples |
| `data.Message.extendedTextMessage.text` | texto com citação ou link |

Ao consumir, tratar os dois formatos de texto.

## Evento `Message` (áudio)

```json
{
  "event": "Message",
  "data": {
    "Info": { "ID": "3EB0F1E2D3C4B5A6091234", "Type": "media", "MediaType": "audio", "IsFromMe": false, "Chat": "...", "Sender": "..." },
    "Message": {
      "audioMessage": { "mimetype": "audio/ogg; codecs=opus", "seconds": 5, "ptt": true },
      "base64": "T2dnUwACAAAAAAAAAAA..."
    }
  }
}
```

- Com `WEBHOOK_FILES=true` (padrão) o áudio vem em `Message.base64`. Com `false` e MinIO habilitado, vem `mediaUrl`.
- Decodificar o base64 e enviar ao STT do 9router. Não gravar o binário em `messages`.
- **Risco:** base64 aumenta o tamanho da mensagem. Ver limite do plano no [cloudamqp.md](cloudamqp.md).

## Enviar texto

`POST /send/text`, header `apikey: <token da instância>`:

```json
{
  "number": "5511999999999",
  "text": "Seu horário foi confirmado para amanhã às 14h.",
  "delay": 1200,
  "quoted": { "messageId": "3EB0...", "participant": "5511999999999@s.whatsapp.net" }
}
```

- `number`: somente dígitos, com DDI. O middleware valida e converte para JID.
- `delay` em milissegundos simula digitação.
- `quoted` é opcional.
- Resposta: `data.Info.ID` é o `wa_message_id` da mensagem enviada; gravar em `messages` com `direction='outbound'`.

## Presença e leitura

| Rota | Corpo |
|---|---|
| `POST /message/presence` | `{ "number": "...", "state": "composing" \| "paused", "isAudio": false }` |
| `POST /message/markread` | `{ "number": "...", "id": ["3EB0..."] }` |

Usar `presence` antes de responder para mostrar "digitando".

## Erros

| HTTP | Significado |
|---|---|
| `401` | `apikey` ausente ou não corresponde à instância |
| `400` | corpo inválido |
| `404` | destinatário ou instância não encontrada |
| `500` | erro interno; tratar como retentável |

Retentar envio com backoff. Não retentar `400` e `401`.

## Não usado nesta versão

- `WEBHOOK_URL` e `webhookUrl`: entrega por HTTP, retentativa de 5 vezes a cada 30 s.
- `/message/downloadmedia`: não necessário, o áudio já chega no evento.
- NATS, WebSocket.
