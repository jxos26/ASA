import { useId, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

/** A labelled text input. */
export function Field({ label, className, ...input }: { label: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...input} />
    </div>
  );
}

/** A labelled dropdown. options = [value, text][] */
export function Choice({ label, options, className, ...select }: { label: string; options: [string, ReactNode][] } & Omit<ComponentProps<"select">, "size">) {
  const id = useId();
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} className="w-full" {...select}>
        {options.map(([v, t]) => <NativeSelectOption key={v} value={v}>{t}</NativeSelectOption>)}
      </NativeSelect>
    </div>
  );
}
