"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function UrlStartForm({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [checking, setChecking] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      toast.error("Enter a website URL");
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    } catch {
      toast.error("That does not look like a valid URL");
      return;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      toast.error("Only http:// and https:// URLs are supported");
      return;
    }
    setChecking(true);
    try {
      router.push(`/projects/new?url=${encodeURIComponent(parsed.toString())}`);
    } finally {
      setChecking(false);
    }
  };

  return (
    <form onSubmit={submit} className={compact ? "flex gap-2" : "flex flex-col gap-2 sm:flex-row"}>
      <Input
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        placeholder="https://example.com"
        aria-label="Website URL"
        autoComplete="url"
        className={compact ? "h-10 flex-1" : "h-11 flex-1 bg-[#0b0d10] px-3.5 text-[14px]"}
      />
      <Button type="submit" size="lg" variant="accent" className={compact ? "h-10" : "h-11 px-5"} disabled={checking}>
        {checking ? <Loader2 className="size-4 animate-spin" /> : null}
        Start analysis
        <ArrowRight className="size-4" />
      </Button>
    </form>
  );
}
