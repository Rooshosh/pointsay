import * as Parts from '@radix-ui/react-tabs';
import type { ComponentProps } from 'react';

export const Tabs = Parts.Root;
export const TabsList = Parts.List;

export function TabsTrigger(props: ComponentProps<typeof Parts.Trigger>) {
  return <Parts.Trigger data-slot="tab" {...props} />;
}
