import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2.5 rounded-xl font-semibold whitespace-nowrap transition duration-[120ms] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-action text-primary-foreground hover:brightness-94',
        dark: 'bg-foreground text-background hover:bg-foreground/85',
        outline: 'border bg-card text-foreground hover:border-foreground',
        soft: 'bg-primary-soft text-foreground hover:brightness-94',
        ghost: 'text-foreground hover:bg-accent',
        link: 'text-foreground underline underline-offset-4 hover:text-primary',
      },
      size: {
        default: 'h-12 px-5.5 text-base',
        lg: 'h-13 px-6 text-base',
        sm: 'h-11 px-4 text-sm',
        icon: 'size-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot.Root : 'button';
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
