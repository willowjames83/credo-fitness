"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { get, getProfile, newId, put } from "@/data/repo";
import { programFromSnapshot, type ProgramShareSnapshot } from "@/domain/coach";

const importedKey = (code: string) => `credo-imported-share:${code}`;

/**
 * "Use this program" on a public share page: copies the program into this device's local
 * database (it syncs if the viewer has an account) and opens it. Visitors who haven't set Credo
 * up yet go through `/app` first (onboarding); the program waits in their library.
 */
export function UseProgramButton({ code, snapshot }: { code: string; snapshot: ProgramShareSnapshot }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function use() {
    setBusy(true);
    setError(null);
    try {
      let id: string | null = null;
      try {
        id = localStorage.getItem(importedKey(code));
      } catch {
        // storage unavailable
      }
      if (!id || !(await get("programs", id))) {
        id = newId();
        await put("programs", programFromSnapshot(snapshot, { id, now: Date.now() }));
        try {
          localStorage.setItem(importedKey(code), id);
        } catch {
          // fine: a second tap would import a second copy
        }
      }
      const profile = await getProfile();
      router.push(profile?.onboardedAt ? `/app/train/programs/${id}` : "/app");
    } catch {
      setError("Couldn't add the program on this device. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="ember" size="lg" loading={busy} onClick={() => void use()} trailingIcon={<ArrowRight aria-hidden />}>
        Use this program
      </Button>
      {error ? (
        <p role="alert" className="text-13 text-danger-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
