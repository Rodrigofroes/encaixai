# Telas

Desenho no FigCraft: arquivo "OpenBot Tema", aba **Secretaria**. Computador em 1440 × 1024 e celular em 390 × 844. Rotas da API em [`api.md`](../../api/docs/api.md).

| Tela | Rota do painel | API | Telas e estados no FigCraft | Task |
|---|---|---|---|---|
| Login | `/login` | `POST /auth/login` | Login, senha errada, bloqueado, Sessão encerrada, claro, celular | [T04](tasks/T04.md) |
| Estrutura | — | `GET /auth/me` | Barra lateral, Barra inferior, Mais, Carregando, Lista vazia, Erro ao carregar, Sem permissão | [T05](tasks/T05.md) |
| Serviços | `/servicos` | `/services` | Serviços, novo, nome repetido, claro, celular | [T06](tasks/T06.md) |
| Horários | `/horarios` | `/business-hours` | Horários, editar dia, celular | [T07](tasks/T07.md) |
| Feriados | `/feriados` | `/holidays` | Feriados, novo, salvo com agendamentos | [T08](tasks/T08.md), [T17](tasks/T17.md) |
| Conhecimento | `/conhecimento` | `/documents` | Conhecimento, detalhe, excluir | [T09](tasks/T09.md) |
| Usuários (só admin) | `/usuarios` | `/users` | Usuários, novo, trocar senha, desativar | [T10](tasks/T10.md) |
| WhatsApp | `/whatsapp` | `/whatsapp` | desconectado, gerando, QR Code e código, código falhou, expirado, conectado, desconectar; celular | [T11](tasks/T11.md) |
| Conversas | `/conversas` | `/conversations` | Conversas, agente parado; celular: lista, aberta, agente parado | [T12](tasks/T12.md) |
| Agenda | `/agenda` | `/appointments`, `/availability` | Agenda, detalhe do agendamento; celular | [T15](tasks/T15.md), [T16](tasks/T16.md) |
| Clientes | `/clientes` | `/contacts` | sem desenho | [T18](tasks/T18.md) |
| Status | `/status` | `/health/ready` | Status | [T13](tasks/T13.md) |

`/` leva a `/conversas`.

## Diferenças em relação ao desenho

- **Menu:** sem Início, no computador e no celular.
- **Troca de tema:** não estava no desenho. Fica acima do usuário, no menu, e na tela Mais.
- **Contadores do Início:** não aparecem em lugar nenhum. O aviso de WhatsApp desconectado passa para o topo do painel.
- **Copiar horários:** o desenho só tinha o botão; a janela foi criada no mesmo estilo.
- **Feriados:** no lugar de "Ver na agenda", a lista dos clientes marcados, com remarcação. Ela e a tela Clientes não têm desenho.
- **Agenda:** sem cancelar; só remarcar e criar.
- **Conversas barradas:** só pelo filtro, sem ícone na lista; a API não informa por conversa.

## Fora por falta de rota na API

| Tela | Falta na API |
|---|---|
| Início | resumo do dia: agendamentos, conversas, mensagens barradas |

Desenho pronto no FigCraft. Entra quando a rota existir.
