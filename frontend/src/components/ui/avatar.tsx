import * as React from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { useTheme } from "@/components/theme-provider";
import { cn, initials, toneFor } from "@/lib/utils";

const SIZES = {
  xs: "h-6 w-6 text-[9.5px]",
  sm: "h-7 w-7 text-[10px]",
  md: "h-8 w-8 text-[11px]",
  lg: "h-10 w-10 text-xs",
  xl: "h-12 w-12 text-sm",
} as const;

export function Avatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const { resolvedTheme } = useTheme();
  const tone = toneFor(name, resolvedTheme === "dark");
  return (
    <AvatarPrimitive.Root
      className={cn("relative flex shrink-0 overflow-hidden rounded-full select-none", SIZES[size], className)}
    >
      <AvatarPrimitive.Fallback
        className="flex h-full w-full items-center justify-center rounded-full font-semibold tracking-tight"
        style={{ backgroundColor: tone.bg, color: tone.fg }}
      >
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
