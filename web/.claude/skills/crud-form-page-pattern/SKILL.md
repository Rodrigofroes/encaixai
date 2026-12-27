---
name: crud-form-page-pattern
description: Use ao criar ou alterar telas de cadastro/edição em Next.js com shadcn/ui, react-hook-form e zod, seguindo o padrão página fina + seção compartilhada + hook + service.
---

# Padrão de página CRUD com formulário (Next.js + shadcn/ui + zod)

Este padrão vale para qualquer entidade (insumo, produto, cliente, categoria). Use o módulo de insumos como referência: `feedstock` é o nome da entidade, `Insumo` é o nome em português usado na UI.

## Estrutura de arquivos

```
src/app/admin/<entidade>/create/page.tsx          -> página de criação (fina)
src/app/admin/<entidade>/edit/[id]/page.tsx       -> página de edição (fina)
src/components/<dominio>/<entidade>Section.tsx    -> seção: cabeçalho, botão voltar, Card, submit
src/components/<dominio>/<entidade>Form.tsx       -> campos (recebe `form` por props)
src/hooks/use<Entidade>.ts                        -> estado, form, chamadas ao service
src/lib/validations/<entidade>.ts                 -> schema zod + tipo inferido
src/lib/api/<entidade>.service.ts                 -> chamadas HTTP, nunca lançam erro
src/types/entities/<entidade>Entity.ts            -> interface e enums da entidade
```

## Regras obrigatórias

1. **Criar e editar usam a mesma seção.** A diferença é só a prop `id`. Não crie um formulário separado para edição.
2. **Páginas são finas.** Só renderizam a seção. Na página de edição, o `params` é uma Promise no Next 15: `const { id } = await params;`.
3. **Seção decide o fluxo:** `id ? update : create`. Redireciona para a listagem somente se a operação deu certo.
4. **Hook retorna sucesso.** `create`, `update` e `remove` devolvem `Promise<boolean>`. A seção usa esse retorno para decidir o `router.push`. Nunca navegue sem checar.
5. **Service não lança erro.** Retorna `ApiResponse` com `success`, `details` e `code`. O hook mostra `details` no toast.
6. **Feedback sempre por toast** (`sonner`) em sucesso e erro, com mensagem em português.
7. **Schema zod é a fonte da verdade** dos campos. Mensagens de erro em português. O tipo do formulário sai de `z.infer`.
8. **Números vindos de input** usam `z.coerce.number()`, porque inputs entregam string.
9. **Enums** (como unidade) usam `Select` do shadcn com valores de `z.enum(ENUM)`, nunca campo de texto livre.
10. **Valores padrão** do form são strings vazias ou o valor do enum, nunca `undefined` em campo controlado.

## Esqueletos

### Schema (`src/lib/validations/<entidade>.ts`)
```ts
import z from 'zod';
import { UNIT_TYPE } from '@/types/entities/feedstockEntity';

export const feedstockSchema = z.object({
  name: z.string().min(1, { message: 'Nome é obrigatório' }),
  description: z.string().min(1, { message: 'Descrição é obrigatória' }),
  sku: z.string().min(1, { message: 'SKU é obrigatório' }),
  availableQtd: z.coerce.number().int().min(1, { message: 'Quantidade disponível é obrigatória' }),
  unitType: z.enum(UNIT_TYPE, { message: 'Unidade é obrigatória' }),
});

export type FeedstockFormData = z.infer<typeof feedstockSchema>;
```

### Hook (`src/hooks/use<Entidade>.ts`)
```ts
const EMPTY_VALUES: FeedstockFormData = {
  name: '', description: '', sku: '', availableQtd: 0, unitType: UNIT_TYPE.Kg,
};

const useFeedstock = () => {
  const [state, setState] = useState<FeedstockState>(initialState);
  const handleState = useCallback((changes: Partial<FeedstockState>) => {
    setState((prev) => ({ ...prev, ...changes }));
  }, []);

  // defaultValues fixos: não ler o estado aqui
  const form = useForm<FeedstockFormData>({
    resolver: zodResolver(feedstockSchema),
    defaultValues: EMPTY_VALUES,
  });

  const create = useCallback(async (data: FeedstockFormData): Promise<boolean> => {
    handleState({ isLoading: true, error: null });
    try {
      const response = await FeedstockService.create(data);
      if (response.data) {
        toast.success('Insumo criado com sucesso!');
        return true;
      }
      const message = response.details || 'Não foi possível criar o insumo';
      toast.error(message);
      handleState({ error: message });
      return false;
    } catch (error) {
      console.error(error);
      toast.error('Erro ao criar insumo');
      return false;
    } finally {
      handleState({ isLoading: false });
    }
  }, [handleState]);

  const fetchById = useCallback(async (id: string) => {
    handleState({ isLoading: true, error: null });
    try {
      const response = await FeedstockService.findById(id);
      if (response.data) {
        form.reset({ ...EMPTY_VALUES, ...response.data }); // mapear campos se necessário
        handleState({ feedstock: response.data });
      }
    } catch (error) {
      console.error(error);
      handleState({ error: 'Erro ao buscar insumo' });
    } finally {
      handleState({ isLoading: false });
    }
  }, [form, handleState]);

  // update e remove seguem o mesmo molde: retornam boolean

  return { state, form, create, fetchById, /* update, remove */ };
};
```

### Seção (`src/components/<dominio>/<entidade>Section.tsx`)
```tsx
'use client';

interface FeedstockSectionProps { id?: string }

export default function FeedstockSection({ id }: FeedstockSectionProps) {
  const router = useRouter();
  const { form, fetchById, create, update } = useFeedstock();

  useEffect(() => {
    if (id) fetchById(id);
  }, [id, fetchById]);

  const onSubmit = async (data: FeedstockFormData) => {
    const ok = id ? await update(id, data) : await create(data);
    if (ok) router.push('/admin/feedstocks');
  };

  // cabeçalho com título condicional, botão Voltar (Link + Button ghost),
  // <Form {...form}> > <Card> > <form onSubmit={form.handleSubmit(onSubmit)}>
  // botão submit: {id ? 'Atualizar Insumo' : 'Criar Insumo'}
}
```

### Páginas
```tsx
// create/page.tsx
import FeedstockSection from '@/components/insumos/insumoSection';
export default function Page() {
  return <FeedstockSection />;
}
```
```tsx
// edit/[id]/page.tsx
import FeedstockSection from '@/components/insumos/insumoSection';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FeedstockSection id={id} />;
}
```

## Checklist antes de entregar

- [ ] Criar e editar usam a mesma seção e o mesmo componente de formulário
- [ ] Páginas só renderizam a seção
- [ ] Hook retorna `boolean` em create, update e remove
- [ ] Redirecionamento só em caso de sucesso
- [ ] `useEffect` de edição tem todas as dependências, com funções em `useCallback`
- [ ] Schema zod com `coerce` para números e `z.enum` para enums
- [ ] Toasts de sucesso e erro com mensagens em português
- [ ] Service nunca lança erro
- [ ] Mensagens de erro no hook não citam outra entidade (ex.: "categorias")