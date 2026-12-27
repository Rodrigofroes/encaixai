# Encaixaí

O **Encaixaí** é um agente de IA que atende os clientes de um negócio pelo WhatsApp e cuida da agenda.

O cliente escreve ou manda um áudio, como faria com uma pessoa: "tem horário amanhã à tarde?". O agente consulta a agenda, oferece os horários livres e marca no **Google Calendar**. Ele também remarca, cancela e responde dúvidas sobre o negócio. A equipe acompanha as conversas e a agenda por um painel web e pode parar o agente para assumir o atendimento.

Feito para negócios com **um profissional e uma agenda**, como uma barbearia ou um consultório.

> **Estado:** MVP funcional. Rodou só localmente, com um número de teste. Leia [Limites](#limites) antes de usar com clientes.

**Nesta página:** [O que faz](#o-que-faz) · [Como funciona](#como-funciona) · [Google Calendar](#google-calendar) · [Serviços do Docker](#serviços-do-docker) · [Instalação](#instalação) · [Configuração](#configuração) · [Problemas comuns](#problemas-comuns)

## O que faz

**No WhatsApp**
- Entende texto e áudio.
- Consulta os horários livres e marca, remarca ou cancela, também para outra pessoa.
- Respeita o expediente, os feriados e os compromissos que já estão no Google Calendar.
- Responde dúvidas com base nos documentos do negócio.
- Barra ofensas, ameaças e tentativas de mudar as regras do agente.

**No painel**

| Tela | Para quê |
|---|---|
| Agenda | ver a semana, marcar e remarcar; o cliente recebe a mudança e o motivo pelo WhatsApp |
| Feriados | fechar um dia ou parte dele e remarcar quem já estava marcado |
| Conversas | ler o histórico e parar ou voltar o agente em cada conversa |
| Clientes | buscar, corrigir o nome e anotar observações internas |
| Serviços e Horários | preços, durações e expediente |
| Conhecimento | enviar os documentos `.md` que o agente consulta |
| WhatsApp | conectar por QR Code ou código |
| Usuários e Status | acessos da equipe e saúde dos serviços |

## Como funciona

![Arquitetura](docs/arquitetura.svg)

<sub>Desenho editável: [`docs/arquitetura.excalidraw`](docs/arquitetura.excalidraw), para abrir no [Excalidraw](https://excalidraw.com).</sub>

1. O cliente escreve no WhatsApp, e a **Evolution Go** publica a mensagem no **RabbitMQ**.
2. O **worker** grava a mensagem, junta as que chegaram em sequência e transcreve os áudios.
3. Os **guardrails** avaliam o texto. O que é barrado recebe um aviso fixo e não chega ao agente.
4. O **agente** (LangGraph) usa ferramentas para consultar a agenda, marcar e buscar nos documentos. Ele não oferece horários sem consultar a agenda naquele momento.
5. A resposta volta ao cliente pela Evolution Go.

O dono usa o painel, que fala com a **API**. Ela grava no **PostgreSQL** e põe na fila o que o worker precisa fazer, como avisar um cliente ou ler um documento.

| Parte | Tecnologias |
|---|---|
| API e worker ([`api/`](api/README.md)) | Python 3.13, FastAPI, LangGraph, SQLAlchemy |
| Painel ([`web/`](web/README.md)) | Next.js 16, React 19, Tailwind CSS 4, shadcn/ui |
| Banco e busca | PostgreSQL 16 com pgvector: busca por significado e por palavra |
| Mensagens | Evolution Go e RabbitMQ, no CloudAMQP |
| Modelos | 9router, para conversa e transcrição; embeddings locais |

### Google Calendar

Todo agendamento vira um evento no calendário do profissional, e o que ele marca direto no Google também bloqueia o horário.

- **Horário livre:** precisa estar dentro do expediente, fora de feriado, sem outro agendamento no banco e sem compromisso no Google.
- **Marcar:** o agente grava o horário e cria o evento no Google na mesma hora. Com o evento criado, ele responde no WhatsApp que o horário está marcado.
- **Remarcar e cancelar:** altera ou apaga o mesmo evento.
- **Google fora do ar:** o agente avisa que o pedido foi registrado e ainda falta confirmar. O sistema tenta de novo sozinho e, quando o evento é criado, manda outra mensagem ao cliente confirmando o horário. As novas tentativas não duplicam o evento.
- **No evento:** título `Serviço - Cliente` e, na descrição, o telefone e para quem é o atendimento.

O acesso é por uma **service account**, sem login no navegador. Veja [como configurar](#2-google-calendar).

## Serviços do Docker

O [`api/docker-compose.yml`](api/docker-compose.yml) sobe três serviços, com portas abertas só para a própria máquina:

| Serviço | Imagem | Porta | Para que serve | Memória (limite) |
|---|---|---|---|---|
| `postgres` | `pgvector/pgvector:pg16` | 5432 | dados do sistema, memória do agente e vetores; guarda também os bancos da Evolution | 1 GB |
| `evolution-go` | `evoapicloud/evolution-go` | 8080 | liga o WhatsApp ao sistema | 512 MB |
| `embeddings` | `text-embeddings-inference` | 8081 | transforma textos em vetores com o `multilingual-e5-small`, sem custo por uso | 2 GB |

- As tabelas são criadas sozinhas na primeira subida.
- Os dados ficam nos volumes `pgdata` e `hf-cache`. **`docker compose down -v` apaga tudo.**
- A primeira subida baixa o modelo de embeddings, e pode demorar.
- **Computador x86_64 (Intel ou AMD):** troque a tag `cpu-arm64-1.10` por `cpu-1.10`. A atual é para Apple Silicon.

**Fora do Docker:** a API, o worker e o painel rodam em terminais; o RabbitMQ fica no CloudAMQP; o 9router é instalado à parte.

## Instalação

### Você precisa de
- Docker e Docker Compose
- Python 3.13 e [`uv`](https://docs.astral.sh/uv/)
- Node.js 22.22 ou mais novo
- Conta no Google Cloud e no [CloudAMQP](https://www.cloudamqp.com/)
- [9router](https://github.com/decolua/9router) em `http://localhost:20128`
- Um número de WhatsApp **de teste**

### 1. Contas externas

- **CloudAMQP:** crie uma instância e copie a URL que começa com `amqps://`.
- **9router:** conecte um provedor, gere uma chave e escolha um modelo que **use ferramentas** (*tool calling*). Para entender áudio, escolha também um modelo de transcrição.

### 2. Google Calendar

1. No [Google Cloud Console](https://console.cloud.google.com/), crie um projeto e ative a **Google Calendar API**.
2. Em **IAM e administrador → Contas de serviço**, crie uma conta. Ela não precisa de papel no projeto.
3. Na conta criada, abra **Chaves → Adicionar chave → JSON** e salve o arquivo em `api/secrets/service-account.json`.
4. No [Google Calendar](https://calendar.google.com/), abra as configurações da agenda e compartilhe-a com o email da service account, com a permissão **Fazer alterações nos eventos**.
5. Na mesma tela, em **Integrar agenda**, copie o **ID da agenda** para `GOOGLE_CALENDAR_ID`. Não use `primary`: seria a agenda da própria service account.

### 3. API e banco

```bash
cd api
cp .env.example .env              # preencha antes de seguir: veja Configuração
uv sync
docker compose up -d
docker compose ps                 # espere o postgres ficar "healthy"
```

Crie o primeiro administrador:

```bash
uv run --env-file .env python -m src.db.create_admin
```

Abra `http://localhost:8080` e ative a licença da Evolution Go, pedida no primeiro acesso. Não crie instância ali: a API cria a dela.

### 4. Subir o sistema

Um terminal para cada, a partir da raiz:

```bash
# API: http://localhost:8000/docs
cd api && uv run --env-file .env uvicorn src.api.main:create_app --factory --port 8000
```

```bash
# Worker: recebe as mensagens e roda o agente
cd api && uv run --env-file .env python -m src.worker.main
```

```bash
# Painel: http://localhost:3000
cd web && cp .env.example .env.local && npm install && npm run dev
```

### 5. Primeiro uso

1. Entre em `http://localhost:3000` com o administrador que você criou.
2. Em **Status**, confira se os serviços respondem.
3. Em **WhatsApp**, conecte pelo QR Code ou pelo código.
4. Em **Serviços** e **Horários**, cadastre o que o negócio oferece e o expediente. Sem isso, não há horário para marcar.
5. Em **Conhecimento**, envie um `.md` com endereço, formas de pagamento, políticas e dúvidas frequentes. Preços e horários não entram nele.
6. De um número que esteja em `ALLOWED_PHONES`, mande "Quais horários você tem amanhã?".

## Configuração

Tudo fica em `api/.env`. Depois de mudar, reinicie a API e o worker. Se mudar `AMQP_URL` ou `EVOLUTION_GLOBAL_API_KEY`, rode também `docker compose up -d`.

**Obrigatórias**

| Variável | O que colocar |
|---|---|
| `JWT_SECRET` | resultado de `openssl rand -hex 32` |
| `DATABASE_URL` | já vem pronta para o Docker local |
| `AMQP_URL` | URL do CloudAMQP |
| `EVOLUTION_GLOBAL_API_KEY` | invente uma chave longa; o container e a API usam a mesma |
| `LLM_API_KEY`, `LLM_MODEL` | chave e modelo do 9router |
| `GOOGLE_CALENDAR_ID` | ID da agenda |
| `GOOGLE_SERVICE_ACCOUNT_FILE` | já aponta para `./secrets/service-account.json` |
| `ALLOWED_PHONES` | números que o agente atende, com DDI, separados por vírgula, como `5511999990000`; `*` atende todos |

**Para rodar em `http://localhost`:** `COOKIE_SECURE=false`. Com HTTPS, deixe `true`.

**Opcionais**

| Variável | Uso |
|---|---|
| `STT_MODEL` | modelo de transcrição; vazio, o agente pede que o cliente escreva |
| `GUARDRAIL_MODEL` | modelo que avalia ofensas e ataques; vazio, usa o `LLM_MODEL` |
| `GOOGLE_CALENDAR_TIMEZONE` | fuso do negócio; padrão `America/Sao_Paulo` |
| `DEBOUNCE_SECONDS` | espera para juntar mensagens em sequência; padrão 2 |

As demais estão comentadas em [`api/.env.example`](api/.env.example). O painel só usa `API_URL`, em `web/.env.local`, que já aponta para `http://localhost:8000`.

## Problemas comuns

| Sintoma | O que verificar |
|---|---|
| Worker não sobe: "Variáveis obrigatórias ausentes" | a mensagem lista o que falta no `.env` |
| O login não se mantém em `localhost` | `COOKIE_SECURE=false` e reinicie a API |
| O agente não responde | worker no ar, WhatsApp conectado, número em `ALLOWED_PHONES` e agente não parado na conversa |
| Agendamento fica pendente | agenda compartilhada com a service account, com permissão de alterar eventos |
| Nenhum horário livre | expediente do dia em Horários, feriados e compromissos no Google |
| `embeddings` não sobe | imagem certa para o processador e 2 GB de memória livres para o Docker |

Para ver os logs dos serviços: `cd api && docker compose logs -f evolution-go`.

## Testes

```bash
cd api && uv run pytest    # precisa do Docker no ar; não usa Google, WhatsApp nem o modelo reais
```

```bash
cd web && npm run typecheck && npm run lint && npm test
```

## Segurança

- Segredos ficam só em `api/.env` e `api/secrets/`, fora do Git, assim como os backups do banco.
- O login usa cookies HttpOnly, e os dados da API exigem login.
- Antes de publicar na internet, troque a senha padrão do PostgreSQL e use HTTPS com `COOKIE_SECURE=true`.

## Limites

- A Evolution Go **não é a API oficial do WhatsApp**. O número pode ser bloqueado.
- Mensagens e áudios passam pelo CloudAMQP e pelo provedor do modelo. Avise seus clientes e confira as exigências da LGPD.
- Atende um negócio, um profissional e um calendário.
- Não envia lembretes automáticos nem cancela pelo painel.

## Documentação

- **Geral:** [Arquitetura](api/docs/arquitetura.md) · [Banco de dados](api/docs/banco-de-dados.md) · [Rotas da API](api/docs/api.md) · [Telas](web/docs/telas.md)
- **Integrações:** [Google Calendar](api/docs/integracoes/google-calendar.md) · [Evolution Go](api/docs/integracoes/evolution-go.md) · [CloudAMQP](api/docs/integracoes/cloudamqp.md) · [9router](api/docs/integracoes/9router.md) · [Embeddings](api/docs/integracoes/embeddings.md)
- **Histórico:** tasks da [API](api/docs/tasks/README.md) e do [painel](web/docs/tasks/README.md)

## Licença

[MIT](LICENSE). As skills em `api/.agents/` e `web/.agents/` são de terceiros e seguem as licenças dos seus autores.
