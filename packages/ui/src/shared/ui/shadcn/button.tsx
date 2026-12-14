import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[background-color,color,border-color,box-shadow,scale] duration-fast ease-out outline-none press select-none focus-visible:focus-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.18)] hover:bg-primary/90 active:bg-primary/85",
        outline:
          "border-border-strong bg-background text-text-strong shadow-[inset_0_1px_0_oklch(1_0_0/0.8),0_1px_1px_oklch(0.2_0.01_265/0.05)] hover:bg-fill-subtle aria-expanded:bg-fill-subtle dark:shadow-none",
        secondary: "bg-fill text-text-strong hover:bg-fill-subtle aria-expanded:bg-fill",
        ghost:
          "text-text-secondary hover:bg-fill-subtle hover:text-text-strong aria-expanded:bg-fill aria-expanded:text-text-strong",
        destructive:
          "bg-destructive/10 text-destructive-foreground hover:bg-destructive/15 dark:bg-destructive/15 dark:hover:bg-destructive/25",
        link: "text-text-strong underline-offset-4 hover:text-primary hover:underline",
      },
      size: {
        default:
          "h-(--control-h) gap-1.5 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        xs: "h-6 gap-1 px-1.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-(--control-h) gap-1.5 px-2 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-3",
        icon: "size-(--field-h)",
        "icon-xs":
          "size-5 rounded-sm before:absolute before:-inset-1 before:content-[''] [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-(--control-h)",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
