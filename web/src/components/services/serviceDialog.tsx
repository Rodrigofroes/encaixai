"use client";

import { ServiceForm } from "@/components/services/serviceForm";
import { FormDialog } from "@/components/shared/formDialog";
import type { DialogControl } from "@/hooks/useDialog";
import type { Service } from "@/types/entities/serviceEntity";

/** Cadastra ou, com um serviço em `dialog.item`, edita. */
export function ServiceDialog({ dialog, onSaved }: { dialog: DialogControl<Service>; onSaved: () => void }) {
  return (
    <FormDialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <ServiceForm
        key={dialog.turn}
        service={dialog.item}
        onSaved={() => {
          dialog.onOpenChange(false);
          onSaved();
        }}
      />
    </FormDialog>
  );
}
