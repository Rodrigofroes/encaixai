@AGENTS.md

# Encaixaí: painel web

Painel do Encaixaí: login, conversas, serviços, horários, feriados, conhecimento, usuários, WhatsApp e status. Consome a API de [`../api`](../api/README.md).

## Stack

- **Framework:** Next.js 16 (App Router, Turbopack, Cache Components) + React 19 + TypeScript
- **Componentes:** shadcn/ui sobre **Base UI**, Tailwind CSS 4, `lucide-react`
- **Requisições:** Axios, sempre para o API Router do próprio Next
- **Estado compartilhado:** Zustand
- **Formulários:** react-hook-form + zod
- **Avisos:** `sonner`
- **Tema:** `next-themes`, claro e escuro, com os tokens do FigCraft
- **Testes:** Vitest, Testing Library e MSW
- **Pacotes:** `npm`

## Regras

- O navegador só fala com `/api/v1/...` do Next, que repassa para `API_URL`. Não chamar a API direto nem criar variável `NEXT_PUBLIC_` com a URL.
- Login por cookies HttpOnly da API: nenhum token no JavaScript, no `localStorage` nem no Zustand.
- As páginas do Next não recebem esses cookies (só `/api/v1` recebe). A proteção das telas é no cliente, por `GET /auth/me`; quem protege os dados é a API.
- Cadastros seguem a skill `crud-form-page-pattern`, mas em **janela** sobre a lista, não em página própria. Criar e editar usam a mesma janela e o mesmo formulário.
- Service nunca lança erro; hook devolve `boolean`; a janela só fecha em caso de sucesso.
- Zustand guarda só o que é compartilhado: usuário, situação do WhatsApp e preferências de tela. Listas e formulários ficam nos hooks.
- Cores só por token (`bg-card`, `text-muted-foreground`). Medidas e cores em `docs/tema.md`; o desenho do FigCraft vence qualquer skill de design.
- Agenda: criar e remarcar, sem cancelar. A prévia do aviso (`src/lib/notice.ts`) repete o texto de `../api/src/worker/notices.py`: mudar os dois juntos.
- Textos da tela em português. Estado nunca depende só da cor.
- Dados da API que valem como senha (QR Code e código do WhatsApp) não vão para log, URL nem armazenamento.
- Tela sem rota na API não entra. Início está nesse caso (`docs/telas.md`).

## Estrutura de pastas

```text
web/
├── docs/
│   ├── arquitetura.md
│   ├── telas.md                  tela, rota do painel, rota da API e estados
│   ├── tema.md                   tokens do FigCraft e nomes no shadcn
│   ├── skills.md                 quando usar cada skill e desvios
│   ├── tasks/                    uma task por etapa (T00–T18) e índice
│   └── implementacao/            registro do que foi feito por task
├── .claude/skills/               skills do projeto
├── src/
│   ├── app/                      páginas e API Router
│   ├── components/ui/            componentes do shadcn
│   ├── components/<dominio>/     lista, janela e formulário de cada cadastro
│   ├── hooks/                    estado, formulário e avisos por entidade
│   ├── lib/api/                  Axios e services
│   ├── lib/validations/          schemas zod
│   ├── stores/                   Zustand
│   └── types/entities/           interfaces e enums
├── tests/
├── .env.example
└── components.json
```

Pastas ainda vazias nascem na task que as usa.

## Comandos

```bash
npm run dev         # http://localhost:3000
npm run typecheck
npm run lint
npm test
npm run build
npx shadcn@latest add <componente>
```

## Skills

Precedência: **este arquivo vence a skill**. Detalhes e desvios em [docs/skills.md](docs/skills.md).

- `crud-form-page-pattern`: todo cadastro.
- `shadcn`: qualquer componente de interface.
- `frontend-patterns`: hooks, desempenho e acessibilidade.
- `frontend-design`: só para o que o FigCraft não definir.
- `migrate-radix-to-base`: só para trazer componente feito em Radix.

## Tasks e implementação

- Cada etapa é uma task em [docs/tasks/](docs/tasks/README.md): nome, descrição, modelo usado, hora de início, hora de fim e check.
- O que foi feito, como, erros e correções ficam em [docs/implementacao/](docs/implementacao/README.md), com o mesmo código (`TNN`).
- Ao iniciar: preencher modelo e hora de início. Ao concluir: hora de fim e `[x]` só com os critérios verificados.
- Horários no fuso de Brasília (`America/Sao_Paulo`), com `date` na hora de registrar.
- A numeração é do painel. Para citar uma task da API, escrever "T35 da API".
