# Skills do projeto

Ficam em `.claude/skills/`. `crud-form-page-pattern` é uma pasta própria; as demais são links para `.agents/skills/`, com origem e versão em `skills-lock.json`.

**Precedência:** [`CLAUDE.md`](../CLAUDE.md) vence qualquer skill. Entre skills, em cadastros: `crud-form-page-pattern`, depois `shadcn`, depois as demais.

| Skill | Usar em | Tasks |
|---|---|---|
| `crud-form-page-pattern` | cadastros: camadas, retorno `boolean`, zod, avisos | T06 a T10 |
| `shadcn` | instalar, compor e ajustar componentes | T02, T04 a T13 |
| `frontend-patterns` | hooks, `useDebounce`, desempenho, teclado e foco | T03 a T13 |
| `frontend-design` | textos de tela, contraste, foco, movimento reduzido | T02, T05 |
| `migrate-radix-to-base` | só se um componente externo vier em Radix | nenhuma |

## Conflitos e desvios

| Tema | A skill sugere | O projeto decide | Motivo |
|---|---|---|---|
| Criar e editar | `crud-form-page-pattern`: páginas `/create` e `/edit/[id]` | janela sobre a lista, com as mesmas camadas | decisão do usuário; é o desenho do FigCraft |
| Depois de salvar | `crud-form-page-pattern`: `router.push` para a lista | fechar a janela e recarregar a lista, só com sucesso | consequência da janela |
| Pasta das telas | `crud-form-page-pattern`: `src/app/admin/<entidade>` | `src/app/(painel)/<nome em português>` | o painel inteiro é administrativo |
| Avisos | `shadcn`: componente `toast` em Base UI | `sonner` | a skill de cadastro exige; decisão do usuário |
| Formulário | `crud-form-page-pattern`: `<Form {...form}>` | `Field` + `FieldGroup`, com `Controller` quando preciso | regra da skill `shadcn` para a versão atual |
| Requisições e formulários | `frontend-patterns`: `fetch`, `useState` e Context | Axios, react-hook-form + zod e Zustand | stack definida pelo usuário |
| Animação | `frontend-patterns`: Framer Motion | só as transições do shadcn | sem necessidade identificada |
| Identidade visual | `frontend-design`: criar paleta e tipografia próprias | tema do FigCraft | já decidido e desenhado |

## Como as skills aparecem nas tasks

Cada task lista as skills que usa em **Skills**. Na implementação, o registro diz se a skill foi aplicada e, quando houve desvio novo, qual.
