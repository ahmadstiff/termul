import ada from "@/assets/ada.png";
import { cn } from "@/lib/utils";

/** The Cardano mark beside an ADA label; decorative, since the label already says ADA. */
export function AdaMark({ className }: { className?: string }) {
  return <img src={ada} alt="" width={16} height={16} className={cn("size-4 shrink-0 rounded-full", className)} />;
}
