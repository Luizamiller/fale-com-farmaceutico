import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";

import { api, ApiError, type Papel, type Usuario } from "./api";

export const HOME: Record<Papel, string> = { cliente: "/c", farmaceutico: "/f", encarregado: "/dpo" };

export function useEu() {
  return useQuery<Usuario | null>({
    queryKey: ["eu"],
    queryFn: async () => {
      try { return await api.eu(); } catch (e) { if (e instanceof ApiError && e.status === 401) return null; throw e; }
    },
    staleTime: 60_000,
  });
}

export function useSair() {
  const qc = useQueryClient();
  return async () => {
    try { await api.sair(); } finally { qc.clear(); window.location.assign("/entrar"); }
  };
}

export function Protegido({ papel, children }: { papel: Papel; children: ReactNode }) {
  const { data: eu, isLoading } = useEu();
  const loc = useLocation();
  if (isLoading) return <div className="grid min-h-dvh place-items-center text-ink-3">Carregando</div>;
  if (!eu) return <Navigate to={`/entrar?voltar=${encodeURIComponent(loc.pathname)}`} replace />;
  if (eu.papel !== papel) return <Navigate to={HOME[eu.papel]} replace />;
  return <>{children}</>;
}
