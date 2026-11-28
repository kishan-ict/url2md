"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { StatusResponse } from "@/types/api";
import { toast } from "sonner";

interface ProjectContextValue {
  projectId: string;
  status: StatusResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  cancel: () => Promise<void>;
  reanalyze: () => Promise<void>;
  busy: string | null;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error("useProject must be used inside ProjectProvider");
  return ctx;
}

const ACTIVE_STATUSES = new Set(["queued", "running", "pausing", "cancelling"]);

export function ProjectProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: React.ReactNode;
}) {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await apiRequest<StatusResponse>(`/api/projects/${projectId}/status`);
      if (!mounted.current) return;
      setStatus(data);
      setError(null);
    } catch (err) {
      if (!mounted.current) return;
      setError(errorMessage(err));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!status) return;
    const active =
      ACTIVE_STATUSES.has(status.job?.status ?? "") ||
      status.isActive ||
      ACTIVE_STATUSES.has(status.project.status);
    if (!active) return;
    const timer = setInterval(() => {
      void refresh();
    }, 1500);
    return () => clearInterval(timer);
  }, [status, refresh]);

  const action = useCallback(
    async (kind: "pause" | "resume" | "cancel" | "reanalyze", label: string) => {
      setBusy(kind);
      try {
        const jobId = status?.job?.id;
        if (kind === "reanalyze") {
          await apiRequest(`/api/projects/${projectId}/analyze`, {
            method: "POST",
            body: JSON.stringify({}),
          });
        } else {
          if (!jobId) throw new Error("No analysis job found");
          await apiRequest(`/api/jobs/${jobId}/${kind}`, { method: "POST", body: "{}" });
        }
        toast.success(label);
        await refresh();
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setBusy(null);
      }
    },
    [projectId, status, refresh],
  );

  const value = useMemo<ProjectContextValue>(
    () => ({
      projectId,
      status,
      loading,
      error,
      refresh,
      busy,
      pause: () => action("pause", "Pausing analysis"),
      resume: () => action("resume", "Resuming analysis"),
      cancel: () => action("cancel", "Cancelling analysis"),
      reanalyze: () => action("reanalyze", "New analysis started"),
    }),
    [projectId, status, loading, error, refresh, busy, action],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}
