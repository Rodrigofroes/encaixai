"use client";

import { EyeIcon, EyeOffIcon, LockIcon, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

interface FieldTextProps {
  label: string;
  hint?: string;
  error?: { message?: string };
}

/** Liga rótulo, dica e erro ao campo. */
function useField({ hint, error }: Omit<FieldTextProps, "label">) {
  const id = useId();
  const errorId = `${id}-erro`;
  const hintId = `${id}-dica`;
  const control = { id, "aria-invalid": !!error, "aria-describedby": error ? errorId : hint ? hintId : undefined };
  const message = error ? (
    <FieldError id={errorId}>{error.message}</FieldError>
  ) : (
    hint && <FieldDescription id={hintId}>{hint}</FieldDescription>
  );
  return { control, message };
}

interface TextFieldProps extends FieldTextProps, Omit<React.ComponentProps<"input">, "id"> {
  icon?: LucideIcon;
  /** Texto fixo antes e depois do valor, como "R$" e "min". */
  before?: string;
  after?: string;
  /** Botão no fim do campo. */
  children?: React.ReactNode;
}

export function TextField({ label, hint, error, icon: Icon, before, after, children, ...props }: TextFieldProps) {
  const { control, message } = useField({ hint, error });
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={control.id}>{label}</FieldLabel>
      <InputGroup>
        {(Icon || before) && (
          <InputGroupAddon>
            {Icon && <Icon aria-hidden />}
            {before && <InputGroupText>{before}</InputGroupText>}
          </InputGroupAddon>
        )}
        <InputGroupInput {...control} {...props} />
        {(after || children) && (
          <InputGroupAddon align="inline-end">
            {after && <InputGroupText>{after}</InputGroupText>}
            {children}
          </InputGroupAddon>
        )}
      </InputGroup>
      {message}
    </Field>
  );
}

export function PasswordField(props: Omit<TextFieldProps, "type" | "icon">) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField {...props} icon={LockIcon} type={visible ? "text" : "password"} autoComplete="new-password">
      <InputGroupButton
        size="icon-sm"
        aria-label="Mostrar senha"
        aria-pressed={visible}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <EyeOffIcon /> : <EyeIcon />}
      </InputGroupButton>
    </TextField>
  );
}

export function TextareaField({
  label,
  hint,
  error,
  ...props
}: FieldTextProps & Omit<React.ComponentProps<"textarea">, "id">) {
  const { control, message } = useField({ hint, error });
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={control.id}>{label}</FieldLabel>
      <Textarea {...control} {...props} />
      {message}
    </Field>
  );
}

interface SwitchFieldProps {
  label: string;
  hint: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function SwitchField({ label, hint, checked, onCheckedChange }: SwitchFieldProps) {
  const { control } = useField({ hint });
  return (
    <Field orientation="horizontal" className="rounded-xl bg-secondary px-5 py-4">
      <FieldContent>
        <FieldLabel htmlFor={control.id}>{label}</FieldLabel>
        <FieldDescription id={control["aria-describedby"]}>{hint}</FieldDescription>
      </FieldContent>
      <Switch
        id={control.id}
        aria-describedby={control["aria-describedby"]}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="self-center"
      />
    </Field>
  );
}
