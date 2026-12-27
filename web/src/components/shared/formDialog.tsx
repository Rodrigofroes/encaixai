"use client";

import { CircleXIcon } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

/** O formulário só existe com a janela aberta. Clicar fora não fecha, para não perder o que foi digitado. */
export function FormDialog({ open, onOpenChange, children }: FormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} disablePointerDismissal>
      <DialogContent>{children}</DialogContent>
    </Dialog>
  );
}

interface DialogFormProps {
  title: string;
  description?: string;
  submitLabel: string;
  submitting: boolean;
  /** Falha que não é de um campo específico. */
  error?: string;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  children: React.ReactNode;
}

export function DialogForm({ title, description, submitLabel, submitting, error, onSubmit, children }: DialogFormProps) {
  return (
    <form noValidate method="post" onSubmit={onSubmit} className="flex min-w-0 flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      {children}
      {error && (
        <Alert variant="destructive">
          <CircleXIcon aria-hidden />
          <AlertTitle>{error}</AlertTitle>
        </Alert>
      )}
      <DialogFooter>
        <DialogClose render={<Button variant="secondary" />}>Cancelar</DialogClose>
        <Button type="submit" disabled={submitting}>
          {submitting && <Spinner data-icon="inline-start" />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
