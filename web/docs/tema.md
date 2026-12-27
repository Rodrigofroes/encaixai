# Tema

Valores lidos das variáveis do arquivo "OpenBot Tema" no FigCraft. O painel abre no **escuro**; o claro é opção do usuário. Aplicado em `src/app/globals.css`.

## Cores

| FigCraft | Escuro | Claro | Token no shadcn |
|---|---|---|---|
| Fundo/Canvas | `#1A1A1A` | `#F5F5F6` | `--background` |
| Fundo/Sidebar | `#1A1A1A` | `#F5F5F6` | `--sidebar` |
| Fundo/Superfície | `#212121` | `#FFFFFF` | `--card` |
| Fundo/Superfície elevada | `#242424` | `#FCFCFC` | `--popover` |
| Fundo/Controle ativo | `#2A2A2A` | `#E8E8EB` | `--secondary`, `--muted`, `--accent`, `--sidebar-accent`, `--input` |
| Borda/Agrupada | `#333335` | `#E3E3E6` | `--border`, `--sidebar-border` |
| Borda/Foco | `#979797` | `#6B6B70` | `--ring` |
| Texto/Primário | `#FFFFFF` | `#141414` | `--foreground` e os `-foreground` de card, popover, secondary e accent |
| Texto/Secundário | `#DCDCDC` | `#3A3A3C` | `--subtle-foreground` (novo) |
| Texto/Suave | `#979797` | `#6B6B70` | `--muted-foreground` |
| Texto/Apagado | `#6A6A6A` | `#8E8E93` | `--faint-foreground` (novo): só decoração, contraste baixo |
| Ação/Fundo | `#F0F0F0` | `#1C1C1E` | `--primary` |
| Ação/Texto | `#141414` | `#FFFFFF` | `--primary-foreground` |
| Destaque/Padrão | `#007CF7` | `#007CF7` | `--highlight` (novo) |
| Destaque/Texto | `#42A0FF` | `#0064C8` | `--highlight-text` (novo) |
| Destaque/Suave | `#007CF7 16%` | `#007CF7 12%` | `--highlight-soft` (novo) |
| Status/Sucesso texto | `#31CF76` | `#187A41` | `--success` (novo) |
| Status/Sucesso suave | `#31CF76 12%` | `#1FA85A 12%` | `--success-soft` (novo) |
| Status/Aviso texto | `#FF9412` | `#9C5200` | `--warning` (novo) |
| Status/Aviso suave | `#FF9412 12%` | `#F08A00 14%` | `--warning-soft` (novo) |
| Status/Perigo texto | `#FF6069` | `#C0141D` | `--destructive` |
| Status/Perigo suave | `#FD2F3B 16%` | `#E8222D 12%` | `--destructive-soft` (novo) |
| Status/Info texto | `#8BDEE8` | `#0F6A7D` | `--info` (novo) |
| Status/Info suave | `#6BC7D9 14%` | `#16849B 12%` | `--info-soft` (novo) |
| Marca/Logo | `#D6ADF2` | `#D6ADF2` | `--brand` (novo) |
| Marca/Olho | `#040007` | `#040007` | `--brand-foreground` (novo) |

### Ajustes de contraste

Para o texto ter pelo menos 4,5:1, o código difere do FigCraft em:

| Token | FigCraft | Código |
|---|---|---|
| `--highlight` (fundo com texto branco) | `#007CF7` | `#006AD4` |
| `--muted-foreground`, claro | `#6B6B70` | `#5C5C61` |
| `--success`, claro | `#187A41` | `#16733D` |
| Títulos do menu e itens da barra inferior | Texto/Apagado | `--muted-foreground` |

Também existem no código: `--switch-off` (switch desligado) e `--overlay` (fundo das janelas).

"Novo" = não existe no shadcn; entra em `:root`, `.dark` e `@theme inline`. Porcentagem = opacidade.

## Tipografia

Inter, já configurada em `src/app/layout.tsx`.

| Estilo | Peso | Tamanho / linha |
|---|---|---|
| Display | SemiBold | 32 / 38 |
| Título XL, LG, MD, SM | SemiBold | 24 / 30, 18 / 24, 16 / 22, 15 / 22 |
| Corpo LG, MD | Regular | 15 / 22, 14 / 20 |
| Rótulo LG, MD, SM | Medium | 15 / 22, 14 / 20, 13 / 18 |
| Legenda | Regular | 13 / 18 |
| Mini | Medium | 12 / 16 |

No Tailwind: `text-3xl` = Display, `text-2xl` = Título XL, `text-lg` = Título LG, `text-base` = 15 / 22, `text-sm` = 14 / 20 e `text-xs` = 13 / 18. Campos usam 16 px no celular, para o iPhone não ampliar a tela.

## Medidas dos componentes

Versão encorpada da aba Secretaria, maior que o padrão do shadcn.

| Componente | Altura | Raio |
|---|---|---|
| Botão G / M | 52 / 44 | 16 / 14 |
| Botão de ícone G / M | 52 × 52 / 44 × 44 | 16 / 14 |
| Campo, seleção | 56 | 16 |
| Área de texto | 112 | 16 |
| Switch | 56 × 32 | total |
| Badge | 32 | total |
| Trilho de abas / aba | 52 / 44 | aba: 12 |
| Item do menu lateral | 52 | 16 |
| Caixa de ícone | 52 × 52 | 16 |
| Card | — | 24 a 28 |
| Bolha de conversa | — | 22, com um canto de 6 |
| Barra lateral | 280 de largura | — |
| Barra inferior (celular) | 92 | 24 no topo |

- Ícones: `lucide-react`, 20 px, traço 1,75.
- Alvo de toque mínimo no celular: 44 px.
- Mudar as medidas nas variantes (`cva`) de `src/components/ui/`, não com `className` em cada tela.
