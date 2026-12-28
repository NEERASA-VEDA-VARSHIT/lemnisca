"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setPrimaryResult } from "@/server/actions/results";
import { Button } from "@/components/ui/button";

export function MakePrimaryButton({
  experimentId,
  resultId,
}: {
  experimentId: string;
  resultId: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    try {
      await setPrimaryResult({ experimentId, resultId });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={loading}
      onClick={handleClick}
    >
      {loading ? "Updating..." : "Make primary"}
    </Button>
  );
}
