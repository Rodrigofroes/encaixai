# 9router (LLM e STT)

Gateway local OpenAI-compatível, já instalado na máquina. Fora do `docker-compose`.

> **Estado:** chat com tools validado. Transcrição validada em 2026-12-27 com `STT_MODEL=gemini/gemini-transcribe-1` e um áudio `ogg`/`opus` em português (1,1 s). Do áudio ao agendamento: turnos de 8 a 9 s, com WhatsApp e Google simulados. No mesmo dia, três áudios reais do WhatsApp foram transcritos e respondidos. Com `STT_MODEL` vazio, o agente pede ao cliente que escreva.

## Uso

| Função | Endpoint | Cliente |
|---|---|---|
| Chat (agente, com fallback) | `POST /v1/chat/completions` | `langchain-openai` (`ChatOpenAI`) |
| Transcrição de áudio (STT) | `POST /v1/audio/transcriptions` | `openai` (cliente oficial) |

Embeddings **não** passam pelo 9router: ver [embeddings.md](embeddings.md).

## Configuração

```text
LLM_BASE_URL=http://localhost:20128/v1
LLM_API_KEY=<chave gerada no 9router, se REQUIRE_API_KEY estiver ativo>
LLM_MODEL=<alias configurado no 9router para Claude>
STT_MODEL=<modelo de transcrição configurado no 9router>
```

- Se o worker rodar em container, usar `http://host.docker.internal:20128/v1`.
- Fallback de modelo é responsabilidade do 9router; a aplicação pede o alias, não o modelo real.

## Transcrição

- Claude não transcreve áudio. `STT_MODEL` precisa ser um modelo de transcrição do 9router, em uso hoje: `gemini/gemini-transcribe-1`.
- Enviar o áudio decodificado como arquivo (`ogg`/`opus`). Conferir os formatos aceitos pelo provedor escolhido.
- Limite de tamanho do provedor de STT se aplica; áudios longos devem ser recusados com mensagem ao cliente.

## Registro

Cada chamada gera uma linha em `agent_runs` com modelo, tokens e latência. Não gravar o conteúdo do prompt em log.
