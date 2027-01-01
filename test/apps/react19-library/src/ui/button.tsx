import { Slot } from '@radix-ui/react-slot';
import type { ComponentProps } from 'react';

// The way shadcn/ui writes it: a file of your own around a part from a package.
export function Button({ asChild, ...props }: ComponentProps<'button'> & { asChild?: boolean }) {
  const Part = asChild ? Slot : 'button';
  return <Part data-slot="button" {...props} />;
}
