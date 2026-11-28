import { getDb } from "@/lib/db/client";
import { appSettings } from "@/lib/db/schema";

export interface AppSettings {
  ollamaUrl: string;
  ollamaModel: string;
  aiEnabled: boolean;
  aiSendScreenshots: boolean;
}

const DEFAULTS: AppSettings = {
  ollamaUrl: process.env.OLLAMA_URL?.trim() || "http://127.0.0.1:11434",
  ollamaModel: process.env.OLLAMA_MODEL?.trim() || "",
  aiEnabled: true,
  aiSendScreenshots: true,
};

export function getAppSettings(): AppSettings {
  const db = getDb();
  const rows = db.select().from(appSettings).all();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    ollamaUrl: map.get("ollamaUrl") ?? DEFAULTS.ollamaUrl,
    ollamaModel: map.get("ollamaModel") ?? DEFAULTS.ollamaModel,
    aiEnabled: map.has("aiEnabled") ? map.get("aiEnabled") === "1" : DEFAULTS.aiEnabled,
    aiSendScreenshots: map.has("aiSendScreenshots")
      ? map.get("aiSendScreenshots") === "1"
      : DEFAULTS.aiSendScreenshots,
  };
}

export function saveAppSettings(patch: Partial<AppSettings>): AppSettings {
  const db = getDb();
  const current = getAppSettings();
  const merged: AppSettings = {
    ...current,
    ...patch,
  };
  if (!/^https?:\/\//i.test(merged.ollamaUrl)) {
    throw new Error("Ollama URL must start with http:// or https://");
  }
  const now = new Date();
  const entries: [string, string][] = [
    ["ollamaUrl", merged.ollamaUrl.replace(/\/+$/, "")],
    ["ollamaModel", merged.ollamaModel],
    ["aiEnabled", merged.aiEnabled ? "1" : "0"],
    ["aiSendScreenshots", merged.aiSendScreenshots ? "1" : "0"],
  ];
  for (const [key, value] of entries) {
    db.insert(appSettings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } })
      .run();
  }
  return getAppSettings();
}

export function publicSettings(settings: AppSettings): AppSettings {
  // No secrets exist in these settings; the adapter is provider-independent and local.
  return settings;
}
