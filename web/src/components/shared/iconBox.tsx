import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const iconBoxVariants = cva("flex size-13 shrink-0 items-center justify-center rounded-lg [&_svg]:size-6", {
  variants: {
    variant: {
      default: "bg-secondary text-subtle-foreground",
      highlight: "bg-highlight-soft text-highlight-text",
      success: "bg-success-soft text-success",
      warning: "bg-warning-soft text-warning",
      destructive: "bg-destructive-soft text-destructive",
      info: "bg-info-soft text-info",
    },
  },
  defaultVariants: { variant: "default" },
});

export function IconBox({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof iconBoxVariants>) {
  return <span aria-hidden className={cn(iconBoxVariants({ variant }), className)} {...props} />;
}
