"use client";

import { useEffect, useState } from "react";

/** Abre e fecha uma janela sobre um item da lista; sem item, é um cadastro novo. */
export function useDialog<T = undefined>() {
  const [state, setState] = useState<{ open: boolean; item?: T; turn: number }>({ open: false, turn: 0 });

  // O Next guarda a tela ao sair dela: a janela não pode reaparecer aberta na volta
  useEffect(() => () => setState((previous) => ({ ...previous, open: false })), []);

  return {
    open: state.open,
    /** Continua preenchido ao fechar, para o texto não sumir durante a animação. */
    item: state.item,
    /** Muda a cada abertura: usado como `key`, o formulário começa sempre limpo. */
    turn: state.turn,
    show: (item?: T) => setState((previous) => ({ open: true, item, turn: previous.turn + 1 })),
    onOpenChange: (open: boolean) => setState((previous) => ({ ...previous, open })),
  };
}

export type DialogControl<T = undefined> = ReturnType<typeof useDialog<T>>;
