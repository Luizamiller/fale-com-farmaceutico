import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from "react-router";

import "./index.css";
import { ToastProvider } from "@/components/toast";
import { HOME, Protegido, useEu } from "@/lib/auth";
import { useTemaInicial } from "@/lib/utils";
import { ClientChat, ClientConversas, ClientHome, ClientShell } from "@/pages/client";
import { LoginPage } from "@/pages/login";

useTemaInicial();
const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function Raiz() {
  const { data: eu, isLoading } = useEu();
  if (isLoading) return null;
  return <Navigate to={eu ? HOME[eu.papel] : "/entrar"} replace />;
}

if (import.meta.env.VITE_DEMO) await (await import("./demo/ponte")).iniciarDemo();

const router = createBrowserRouter([
  {
    element: <ToastProvider><Outlet /></ToastProvider>,
    children: [
      { path: "/", element: <Raiz /> },
      { path: "/entrar", element: <LoginPage /> },
      {
        path: "/c", element: <Protegido papel="cliente"><ClientShell /></Protegido>,
        children: [
          { index: true, element: <ClientHome /> },
          { path: "nova", lazy: async () => ({ Component: (await import("@/pages/triage")).TriagePage }) },
          { path: "conversas", element: <ClientConversas /> },
          { path: "conversas/:id", element: <ClientChat /> },
          { path: "privacidade", lazy: async () => ({ Component: (await import("@/pages/privacy")).PrivacyPage }) },
        ],
      },
      {
        path: "/f/:id?",
        lazy: async () => {
          const { ConsolePage } = await import("@/pages/console");
          return { Component: () => <Protegido papel="farmaceutico"><ConsolePage /></Protegido> };
        },
      },
      {
        path: "/dpo",
        lazy: async () => {
          const { DpoPage } = await import("@/pages/dpo");
          return { Component: () => <Protegido papel="encarregado"><DpoPage /></Protegido> };
        },
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, "") || "/" });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
