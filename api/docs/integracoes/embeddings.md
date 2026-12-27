# Embeddings (Hugging Face, local)

Modelo: [`intfloat/multilingual-e5-small`](https://huggingface.co/intfloat/multilingual-e5-small), 384 dimensões, multilíngue (inclui português).

Servido pelo **Text Embeddings Inference** (TEI) num container, endpoint `/v1/embeddings` compatível com OpenAI. Chamado direto pela aplicação, não pelo 9router.

## Container

```yaml
embeddings:
  image: ghcr.io/huggingface/text-embeddings-inference:cpu-arm64-1.10
  command: ["--model-id", "intfloat/multilingual-e5-small", "--port", "80"]
  ports: ["8081:80"]
  volumes: ["hf-cache:/data"]   # pesos baixados uma vez
  mem_limit: 2g
```

- Apple Silicon: `cpu-arm64-1.10`. x86_64: `cpu-1.10`.
- Confirmar a tag atual da imagem no repositório do TEI antes de subir.
- `GET /health` deve responder 200 depois do download.

## Uso

```text
EMBEDDINGS_BASE_URL=http://localhost:8081
EMBEDDING_MODEL=intfloat/multilingual-e5-small
```

O e5 é treinado com prefixos e espera-os:

| Momento | Prefixo |
|---|---|
| Indexar trecho de documento | `passage: ` |
| Buscar pergunta do cliente | `query: ` |

Sem prefixo, a qualidade da busca cai sem erro visível.

Limite do modelo: 512 tokens por entrada. Trechos de até ~400 tokens (dividir por títulos e, se preciso, por parágrafo).

## Dimensão e reindexação

- `knowledge_chunks.embedding` é `vector(384)`.
- Trocar de modelo muda a dimensão: exige nova migração e reindexar tudo. Os arquivos em `storage/` são a fonte para isso.
- Nunca misturar vetores de modelos diferentes na mesma coluna.

## Memória

Uso medido: cerca de 1,2 GB. Com limite de 1 GB o container é encerrado por falta de memória (código 137), por isso `mem_limit: 2g`.
