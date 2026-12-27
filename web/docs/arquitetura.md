# Arquitetura

Desenho do painel. O que já existe em código está no [registro de implementação](implementacao/README.md).

## Visão geral

```mermaid
flowchart LR
  N[Navegador] -- Axios /api/v1 --> R[API Router do Next]
  R -- API_URL --> A[API FastAPI]
```

O navegador só conhece o endereço do painel. `API_URL` é lida no servidor, a cada pedido.

## API Router

| Rota do painel | Destino |
|---|---|
| `/api/v1/[...path]` | `API_URL/api/v1/...` |
| `/api/health` | `API_URL/health/ready` |

- O caminho é o mesmo da API (`/api/v1`), porque os cookies dela são restritos a esse caminho.
- Repassa método, busca, corpo (inclusive upload) e, na volta, status, `Retry-After`, `Location`, `Cache-Control` e **todos** os `Set-Cookie`. Nada é guardado em cache.
- Só esses dois destinos existem. Caminho com `..` é recusado, para não alcançar outra rota do servidor.
- **Origem:** em `POST`, `PUT`, `PATCH` e `DELETE`, o cabeçalho `Origin` precisa ser o do próprio painel; senão, `403`. Conferido isso, o pedido segue sem `Origin`, e a API o aceita com `CORS_ORIGINS` vazio.
- API fora do ar ou lenta demais: `503` com `{ "error": { "code": "unavailable", ... } }`, no formato da API.

**Limitação:** a API vê todos os acessos com o IP do servidor do Next. O bloqueio de 5 tentativas de login passa a valer, na prática, só por email.

## Sessão

1. `POST /auth/login` grava os cookies HttpOnly no navegador.
2. O painel chama `GET /auth/me` e guarda o usuário no Zustand. Enquanto não responde, mostra a tela carregando.
3. Em `401`, o Axios chama `POST /auth/refresh` **uma vez**, mesmo com vários pedidos ao mesmo tempo, e repete cada pedido uma vez.
4. Se a renovação for recusada, recarrega no login com o aviso "Sua sessão terminou". Falha de rede ou `503` não encerra a sessão.
5. Sair chama `POST /auth/logout` e **recarrega a página**. O Next mantém telas visitadas na memória, e recarregar impede que o próximo usuário veja dados do anterior.

O `proxy.ts` do Next não serve para proteger páginas aqui: ele não recebe os cookies, que são restritos a `/api/v1`.

## Camadas de um cadastro

| Camada | Arquivo | Papel |
|---|---|---|
| Página | `src/app/(painel)/servicos/page.tsx` | só renderiza a lista |
| Janela | `src/components/services/serviceDialog.tsx` | o item recebido decide criar ou editar; fecha só com sucesso |
| Formulário | `src/components/services/serviceForm.tsx` | campos, com `Field` e `FieldGroup` |
| Hook | `src/hooks/useService.ts` | estado, form e avisos; `create`, `update` e `remove` devolvem `boolean` |
| Schema | `src/lib/validations/service.ts` | zod: mesmas regras da API |
| Service | `src/lib/api/service.service.ts` | Axios; devolve `ApiResponse`, nunca lança erro |
| Entidade | `src/types/entities/serviceEntity.ts` | interface e enums |

`ApiResponse` traz `success`, `data`, `meta`, `code`, `details` (mensagem para o aviso) e `fields` (erros por campo). Em `422`, cada item de `error.details` aparece no campo correspondente; o que não tiver campo vai para o aviso.

## Estado

| O quê | Onde |
|---|---|
| Usuário logado | Zustand, na memória |
| Situação do WhatsApp (selo do menu e tela) | Zustand, na memória |
| Tema claro ou escuro | `next-themes` |
| Listas, filtros e formulários | hooks |

## Cuidados do Next 16

- `cacheComponents` mantém a tela anterior montada e escondida. Consultas repetidas (WhatsApp e indexação) param no `cleanup` do `useEffect`; formulários são zerados ao abrir a janela.
- `params` e `searchParams` são `Promise`.
- As opções antigas `dynamic`, `revalidate` e `runtime` não são aceitas com `cacheComponents`.
- As páginas do painel declaram `instant = false`: só são montadas depois do login confirmado.
- Antes de usar uma API do Next, consultar `node_modules/next/dist/docs/`, como pede o `AGENTS.md`.
- Horas e dias aparecem sempre no fuso de Brasília (`lib/format.ts`), qualquer que seja o do computador.
