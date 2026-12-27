# Tasks

Uma task por etapa. Cada arquivo traz nome, descrição, modelo utilizado, hora de início, hora de finalização e check. O registro do que foi feito fica em [implementação](../implementacao/README.md).

Check `[x]` só com os critérios verificados. Hora no fuso de Brasília. `—` = não iniciada.

| Task | Nome | Modelo | Início | Fim | Check | Registro |
|---|---|---|---|---|---|---|
| [T00](T00.md) | Planejamento e decisões | Claude Opus 5.6 (`claude-opus-5-6`) | não registrado | 2026-12-23 16:12 | [x] | [registro](../implementacao/T00.md) |
| [T01](T01.md) | Projeto base | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:09 | 2026-12-23 16:12 | [x] | [registro](../implementacao/T01.md) |
| [T02](T02.md) | Tema e componentes | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:13 | 2026-12-23 16:24 | [x] | [registro](../implementacao/T02.md) |
| [T03](T03.md) | API Router e Axios | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:17 | 2026-12-23 16:24 | [x] | [registro](../implementacao/T03.md) |
| [T04](T04.md) | Login e sessão | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:18 | 2026-12-23 16:24 | [x] | [registro](../implementacao/T04.md) |
| [T05](T05.md) | Estrutura do painel | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:18 | 2026-12-23 16:24 | [x] | [registro](../implementacao/T05.md) |
| [T06](T06.md) | Serviços | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:28 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T06.md) |
| [T07](T07.md) | Horários | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:32 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T07.md) |
| [T08](T08.md) | Feriados | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:32 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T08.md) |
| [T09](T09.md) | Conhecimento | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:34 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T09.md) |
| [T10](T10.md) | Usuários | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:34 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T10.md) |
| [T11](T11.md) | WhatsApp | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:37 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T11.md) |
| [T12](T12.md) | Conversas | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:38 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T12.md) |
| [T13](T13.md) | Status | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 16:34 | 2026-12-23 16:50 | [x] | [registro](../implementacao/T13.md) |
| [T14](T14.md) | Validar com a API real | — | — | — | [ ] | [registro](../implementacao/T14.md) |
| [T15](T15.md) | Agenda e detalhe | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 17:30 | 2026-12-23 17:39 | [x] | [registro](../implementacao/T15.md) |
| [T16](T16.md) | Remarcar e novo agendamento | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 17:30 | 2026-12-23 17:39 | [x] | [registro](../implementacao/T16.md) |
| [T17](T17.md) | Feriado com clientes afetados | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 17:30 | 2026-12-23 17:39 | [x] | [registro](../implementacao/T17.md) |
| [T18](T18.md) | Clientes | Claude Opus 5.6 (`claude-opus-5-6`) | 2026-12-23 17:30 | 2026-12-23 17:39 | [x] | [registro](../implementacao/T18.md) |

## Ordem

1. T00 → T01 (concluídas)
2. T02 (tema) e T03 (API Router e Axios), em qualquer ordem (concluídas)
3. T04 (login), depois T05 (estrutura) (concluídas)
4. T06 (serviços) antes dos outros cadastros (concluída)
5. T07, T08, T09 e T10, em qualquer ordem (concluídas)
6. T11, T12 e T13 dependem só da T05 (concluídas)
7. T14 (validar tudo)
8. T15 (agenda), T16 (remarcar), T17 (feriado) e T18 (clientes), depois das T44 e T45 da API (concluídas)
