"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { messageFromWhatsappLink } from "@/features/orders/whatsapp";

/**
 * The fallback beside a WhatsApp link (FMEA #11): when WhatsApp cannot be used (no app, number
 * not on WhatsApp), copy the same message to send by SMS or any other app. If the browser
 * refuses the clipboard, the message is shown to select by hand instead.
 */
export function CopyMessageButton({ link }: { link: string }) {
  const message = messageFromWhatsappLink(link);
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setState("copied");
    } catch {
      setState("manual");
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="outline" onClick={() => void copy()} className="rounded-full">
        Copy message
      </Button>
      <p role="status" className="text-center text-xs text-muted-foreground">
        {state === "copied" ? "Copied. Paste it into SMS or another app." : ""}
      </p>
      {state === "manual" && (
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Copying is blocked here: select the message and copy it.
          <textarea
            readOnly
            value={message}
            rows={5}
            onFocus={(event) => event.currentTarget.select()}
            className="rounded-lg border bg-background p-2 text-sm text-foreground"
          />
        </label>
      )}
    </div>
  );
}
