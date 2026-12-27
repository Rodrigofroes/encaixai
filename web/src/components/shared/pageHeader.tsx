interface PageHeaderProps {
  title: string;
  description?: string;
  /** Filtros e botões, à direita no computador e embaixo no celular. */
  children?: React.ReactNode;
}

export function PageHeader({ title, description, children }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-4">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <h1 className="text-3xl font-semibold">{title}</h1>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {children}
    </header>
  );
}
