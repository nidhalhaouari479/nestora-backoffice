"use client";

import { useOptimistic, useTransition } from "react";
import { Check, RotateCcw } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import { setClientRequestDoneAction } from "./actions";

export function RequestDoneButton({ id, done }: { id: string; done: boolean }) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(done);
  return (
    <button type="button" className="table-link" disabled={pending} aria-busy={pending}
      onClick={() => startTransition(async () => {
        setShown(!shown);
        const result = await setClientRequestDoneAction(id, !shown);
        if (result.error) notify.error(result.error);
      })}>
      {shown ? <><RotateCcw size={14} aria-hidden="true" />Rouvrir</> : <><Check size={14} aria-hidden="true" />Marquer traitée</>}
    </button>
  );
}
