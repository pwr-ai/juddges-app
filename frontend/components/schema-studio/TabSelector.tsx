"use client";

import * as React from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * Props for the TabSelector component
 */
export interface TabSelectorProps {
 /** Current active tab value */
 value: string;
 /** Callback when tab changes */
 onValueChange: (value: string) => void;
 /** Array of tab options */
 tabs: Array<{
 value: string;
 label: string;
 }>;
 /** Tab content - should be TabsContent components */
 children: React.ReactNode;
 /** Optional className for the Tabs container */
 className?: string;
}

/**
 * TabSelector - Reusable tab selector with glassmorphism styling
 *
 * Uses the same styling as the FieldEditor component for consistency.
 *
 * @example
 * ```tsx
 * <TabSelector
 * value={activeTab}
 * onValueChange={setActiveTab}
 * tabs={[
 * { value: "load", label: "Load"},
 * { value: "import", label: "Import"}
 * ]}
 * >
 * <TabsContent value="load">...</TabsContent>
 * <TabsContent value="import">...</TabsContent>
 * </TabSelector>
 * ```
 */
export function TabSelector({
  value,
  onValueChange,
  tabs,
  children,
  className,
}: TabSelectorProps): React.JSX.Element {
  return (
    <Tabs value={value} onValueChange={onValueChange} className={cn("relative z-10", className)}>
      <TabsList className="mb-3 h-9 w-full justify-start gap-4 rounded-md border-0 border-b border-border bg-transparent p-0">
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.value}
            value={tab.value}
            className="relative h-9 flex-none rounded-md border-0 px-0 text-sm font-normal text-ink-soft shadow-none transition-colors duration-150 hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-[inset_0_-2px_0_0_var(--color-foreground)]"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </Tabs>
  );
}
