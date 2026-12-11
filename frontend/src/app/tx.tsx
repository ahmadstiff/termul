import type { BuiltTx } from "@meshsdk/core";
import { Check, CircleCheck, OctagonX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { errorMessage, isSignDeclined, runTx, type TxStep } from "@/chain";
import { TxHash } from "@/app/parts";
import { cn } from "@/lib/utils";

const STEPS: { step: TxStep; label: string; title: string }[] = [
  { step: "build", label: "Building", title: "Building the transaction" },
  { step: "sign", label: "Sign in your wallet", title: "Sign in your wallet" },
  { step: "submit", label: "Submitting", title: "Submitting" },
  { step: "confirm", label: "Submitted", title: "Waiting for confirmation" },
];

function Stepper({ label, current, txHash }: { label: string; current: number; txHash?: string }) {
  return (
    <div className="mt-1 grid gap-2">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <ol className="grid gap-1">
        {STEPS.map((s, i) => (
          <li
            key={s.step}
            aria-current={i === current ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 text-[13px]",
              i < current && "text-muted-foreground",
              i === current && "text-foreground",
              i > current && "text-subtle",
            )}
          >
            <span className="flex size-4 items-center justify-center">
              {i < current ? (
                <Check size={16} strokeWidth={1.5} className="text-positive" />
              ) : (
                <span className={cn("size-1.5 rounded-full", i === current ? "bg-primary" : "bg-subtle/50")} />
              )}
            </span>
            {s.label}
          </li>
        ))}
      </ol>
      {txHash && <TxHash hash={txHash} />}
    </div>
  );
}

/**
 * The one transaction flow: a toast steps through build, sign, submit and
 * confirmation (polling `confirmed`). Resolves true once the chain shows it.
 */
export function useTx() {
  const [busy, setBusy] = useState(false);

  async function run(
    label: string,
    build: () => Promise<BuiltTx>,
    confirmed: (txHash: string) => Promise<boolean>,
  ): Promise<boolean> {
    setBusy(true);
    const id = toast(STEPS[0]!.title, { duration: Infinity, icon: null });
    let txHash: string | undefined;
    try {
      await runTx(build, confirmed, (step, hash) => {
        txHash = hash ?? txHash;
        const current = STEPS.findIndex((s) => s.step === step);
        toast(STEPS[current]!.title, {
          id,
          duration: Infinity,
          icon: null,
          description: <Stepper label={label} current={current} txHash={txHash} />,
        });
      });
      toast("Confirmed on chain", {
        id,
        duration: 8000,
        icon: <CircleCheck size={16} strokeWidth={1.5} className="text-positive" />,
        description: <Stepper label={label} current={STEPS.length} txHash={txHash} />,
      });
      return true;
    } catch (e) {
      const declined = isSignDeclined(e);
      toast(declined ? "Signing cancelled" : `${label} failed`, {
        id,
        duration: declined ? 5000 : 15000,
        icon: declined ? null : <OctagonX size={16} strokeWidth={1.5} className="text-destructive" />,
        description: (
          <div className="mt-1 grid gap-2">
            <span className="text-[13px] break-words text-muted-foreground">
              {declined ? "Nothing was submitted." : errorMessage(e)}
            </span>
            {txHash && <TxHash hash={txHash} />}
          </div>
        ),
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, run };
}
