# Encaixaí: painel web

Painel do Encaixaí, em Next.js 16 com shadcn/ui. Consome a API de [`../api`](../api/README.md).

## Como subir

Requer Node.js 22.22 ou mais novo e a API no ar.

```bash
cp .env.example .env.local    # API_URL: endereço da API
npm install
npm run dev                   # http://localhost:3000
```

| Variável | Uso |
|---|---|
| `API_URL` | Endereço da API, lido só no servidor do Next. Padrão: `http://localhost:8000` |

Para apontar para outra API, troque `API_URL` e reinicie. Não é preciso configurar `CORS_ORIGINS` na API: o navegador só fala com o Next.

## Verificações

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Documentação

- [Arquitetura](docs/arquitetura.md)
- [Telas](docs/telas.md)
- [Tema](docs/tema.md)
- [Skills do projeto](docs/skills.md)
- [Tasks](docs/tasks/README.md) e [registro de implementação](docs/implementacao/README.md)
- [Rotas da API](../api/docs/api.md)
