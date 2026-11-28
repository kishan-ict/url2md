"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Database,
  Eye,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Wifi,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FieldGroup, FieldHint, Input, Label } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { SettingsResponse } from "@/types/api";
import { toast } from "sonner";

interface TestResult {
  ok: boolean;
  models: { name: string; size: number | null; family: string }[];
  error: string | null;
  selectedModel: string | null;
  visionCapable: boolean;
}

interface Health {
  ok: boolean;
  version: string;
  dataDir: string;
  database: string;
  databasePresent: boolean;
  privateTargetsAllowed: boolean;
  timestamp: string;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsResponse["settings"] | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [settingsData, healthData] = await Promise.all([
        apiRequest<SettingsResponse>("/api/settings"),
        apiRequest<Health>("/api/health").catch(() => null),
      ]);
      setSettings(settingsData.settings);
      setHealth(healthData);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!settings) return;
    setSaving(true);
    try {
      const data = await apiRequest<SettingsResponse>("/api/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      setSettings(data.settings);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function runTest() {
    if (!settings) return;
    setTesting(true);
    setTest(null);
    try {
      const result = await apiRequest<TestResult>("/api/settings/test", {
        method: "POST",
        body: JSON.stringify({ ollamaUrl: settings.ollamaUrl, ollamaModel: settings.ollamaModel }),
      });
      setTest(result);
      if (result.ok) toast.success(`Connected — ${result.models.length} model(s)`);
      else toast.error(result.error ?? "Ollama is unavailable");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setTesting(false);
    }
  }

  if (loading && !settings) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (!settings) {
    return (
      <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">
        {error ?? "Settings could not be loaded."}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Settings</h1>
        <p className="mt-1 text-[13px] text-muted">
          Local configuration for this instance. There are no paid providers or cloud API keys.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <Bot className="size-4 text-accent" /> Local AI (optional)
            </CardTitle>
            <CardDescription>
              Ollama interprets your measured evidence. Leave disabled to use deterministic analysis only.
            </CardDescription>
          </div>
          <Badge variant={test?.ok ? "success" : "outline"}>
            {test?.ok ? "Connected" : "Not verified"}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ollamaUrl">Ollama base URL</Label>
              <Input
                id="ollamaUrl"
                type="url"
                placeholder="http://127.0.0.1:11434"
                value={settings.ollamaUrl}
                onChange={(event) => setSettings({ ...settings, ollamaUrl: event.target.value })}
              />
              <FieldHint>Defaults to a local instance. A remote LAN endpoint is allowed if reachable.</FieldHint>
            </div>
            <div>
              <Label htmlFor="ollamaModel">Model</Label>
              <Input
                id="ollamaModel"
                placeholder="e.g. llama3.2 or llava"
                value={settings.ollamaModel}
                onChange={(event) => setSettings({ ...settings, ollamaModel: event.target.value })}
              />
              <FieldHint>Installed model name. Discover models with the test button.</FieldHint>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Toggle
              label="Enable AI interpretation"
              description="Send measured evidence to the configured local model after a crawl."
              checked={settings.aiEnabled}
              onChange={(value) => setSettings({ ...settings, aiEnabled: value })}
            />
            <Toggle
              label="Include desktop screenshot"
              description="Vision-capable models receive the desktop capture as base64. Larger and slower."
              checked={settings.aiSendScreenshots}
              onChange={(value) => setSettings({ ...settings, aiSendScreenshots: value })}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={runTest} disabled={testing}>
              {testing ? <Loader2 className="animate-spin" /> : <Wifi />}
              {testing ? "Testing…" : "Test connection"}
            </Button>
            <Button variant="accent" size="sm" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}
              {saving ? "Saving…" : "Save settings"}
            </Button>
            <span className="ml-auto flex items-center gap-1.5 text-[11px] text-faint">
              <ShieldCheck className="size-3.5" /> Stored only in the local SQLite database
            </span>
          </div>

          {test ? (
            <div className="rounded-lg border border-line bg-[#0b0d10] p-3.5">
              {test.ok ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <CheckCircle2 className="size-4 text-success" />
                    <span className="text-ink">Ollama reachable</span>
                    {test.selectedModel ? (
                      <Badge variant="outline">Selected: {test.selectedModel}</Badge>
                    ) : null}
                    {test.visionCapable ? (
                      <Badge variant="info">
                        <Eye className="size-3" /> Vision capable
                      </Badge>
                    ) : null}
                  </div>
                  {test.models.length ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {test.models.map((model) => (
                        <button
                          key={model.name}
                          type="button"
                          onClick={() => setSettings({ ...settings, ollamaModel: model.name })}
                          className={`rounded border px-2 py-1 font-mono text-[10.5px] transition-colors ${
                            settings.ollamaModel === model.name
                              ? "border-accent/40 bg-accent-soft text-accent"
                              : "border-line text-muted hover:text-ink"
                          }`}
                        >
                          {model.name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[11.5px] text-faint">
                      No models installed. Run <code className="font-mono">ollama pull llama3.2</code>.
                    </p>
                  )}
                </>
              ) : (
                <div className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                  <div>
                    <div className="text-[12.5px] text-ink">Ollama unavailable</div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                      {test.error ?? "Could not reach the configured endpoint."} Analysis will continue without AI notes.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          <div className="flex items-start gap-2 rounded-lg border border-line bg-[#0b0d10] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted">
            <Sparkles className="mt-0.5 size-3.5 shrink-0 text-accent" />
            <span>
              AI output is validated, filtered to real discovered URLs and stored separately from measured evidence. It can
              never override the tokens, components or screenshots.
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <HardDrive className="size-4 text-accent" /> Local environment
          </CardTitle>
          <CardDescription>Read-only diagnostics for this instance.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-[12px]">
          {[
            ["Application version", health?.version ?? "—"],
            ["Database", health?.database ?? "—"],
            ["Database present", health ? (health.databasePresent ? "Yes" : "Created on demand") : "—"],
            ["Data directory", health?.dataDir ?? "—"],
            ["Private targets", health?.privateTargetsAllowed ? "Allowed (test mode)" : "Blocked"],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5 border-b border-line/60 pb-2 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-faint">{label}</span>
              <span className="break-all font-mono text-[11px] text-muted">{value}</span>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-1">
            <Database className="size-3.5 text-faint" />
            <span className="text-[11px] text-faint">
              {health?.privateTargetsAllowed
                ? "ALLOW_PRIVATE_TARGETS=1 — remove this for normal operation."
                : "SSRF guard active: private, loopback and metadata addresses are blocked."}
            </span>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void load()}>
              <RefreshCw /> Refresh
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
