import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** A row in the rail: icon and label; below 1280 px only the icon shows (the label stays readable to screen readers). */
export const RAIL_ITEM =
  'flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted hover:text-foreground max-xl:justify-center'
