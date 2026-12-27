import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface FilterTabsProps<T extends string> {
  label: string;
  options: Record<T, string>;
  value: T;
  onValueChange: (value: T) => void;
}

/** Escolha única entre poucas opções, em linha. */
export function FilterTabs<T extends string>({ label, options, value, onValueChange }: FilterTabsProps<T>) {
  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as T)} className="max-sm:w-full">
      <TabsList aria-label={label} className="max-sm:w-full">
        {Object.entries<string>(options).map(([option, text]) => (
          <TabsTrigger key={option} value={option} className="max-sm:px-2">
            {text}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
