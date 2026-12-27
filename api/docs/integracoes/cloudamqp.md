# CloudAMQP (RabbitMQ hospedado)

Broker das filas do sistema. Não há RabbitMQ local no `docker-compose`.

## Plano

Limites de referência do plano **Little Lemur** (gratuito); confira no painel os do seu plano.

| Limite | Valor |
|---|---|
| Filas | 100 |
| Mensagens enfileiradas | 10.000 |
| Mensagens por mês | 1 milhão |
| Conexões | 20 |
| Fila ociosa | removida após 28 dias |

A instância em uso roda **LavinMQ** 2.12.1, e não RabbitMQ. Validado nela em 2026-12-22: declaração das filas com os argumentos `quorum` (nossos e do Evolution), TTL com retorno à fila de origem, retentativa, `secretaria.dlq` e mensagens de até 4 MB.

## Conexão

```text
AMQP_URL=amqps://USUARIO:SENHA@HOST/VHOST
```

- Usar `amqps://` (TLS).
- A mesma URL vai para o Evolution Go (`AMQP_URL`) e para a aplicação. Cada processo mantém **uma** conexão e usa canais curtos.
- A URL contém senha: só no `.env` e no ambiente do Evolution, nunca no repositório.

## Filas

Ver a tabela em [arquitetura.md](../arquitetura.md#filas). Filas criadas pelo Evolution (`<instanceId>.*`) são declaradas por ele; as nossas (`calendar.sync`, `knowledge.ingest`) são declaradas pela aplicação com `x-queue-type=quorum` e `durable=true`. As do Evolution também levam `x-ha-policy=all`, pois precisam ser idênticas às que ele declara.

## Dead-letter e tentativas

Feitos pela aplicação; não é preciso criar nada no painel. Em falha, a mensagem é publicada numa exchange `secretaria.retry.<segundos>`, cuja fila tem TTL e devolve a mensagem à fila de origem. Esgotadas as tentativas, ela vai para `secretaria.dlq`. Assim não dependemos de o plano permitir policies.

## Limite de mensagem

Áudios entram em base64 no evento `Message`. Um áudio de 1 minuto em Opus pode passar de algumas centenas de KB com o overhead do base64. Mensagens de 4 MB foram aceitas no teste; o limite máximo não foi medido. Se um áudio for recusado, a alternativa é `WEBHOOK_FILES=false` com MinIO (Evolution), e o worker baixa o arquivo pela `mediaUrl`.

## Privacidade

Mensagens, nomes e áudios dos clientes passam pelo CloudAMQP enquanto estão na fila. Registrar isso na política de privacidade do serviço e manter mensagens enfileiradas em tempo mínimo (consumo contínuo, sem acúmulo).

## Cota mensal

Cada mensagem publicada e entregue conta duas vezes na cota. Monitorar no painel. Se a cota acabar, o Evolution perde os eventos (ver risco em [arquitetura.md](../arquitetura.md#riscos-conhecidos)).
