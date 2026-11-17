import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const reais = (v: number) => brl.format(v).replace(/ /g, " ");

export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export const espera = (min?: number) => {
  if (min === undefined || min === null) return "";
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
};

export const DESFECHOS: Record<string, string> = {
  orientado: "Paciente orientado",
  encaminhado_medico: "Encaminhado ao médico",
  produto_indicado: "Produto indicado",
  emergencia_orientada: "Emergência orientada",
  sem_resposta_do_cliente: "Sem resposta do cliente",
  consentimento_revogado: "Consentimento revogado",
  titular_excluiu_conta: "Titular excluiu a conta",
};

export const STATUS: Record<string, string> = {
  aguardando: "Aguardando", em_atendimento: "Em atendimento", encerrada: "Encerrada", emergencia: "Sinal de alerta",
};

export const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

export function useTemaInicial() {
  try {
    const t = localStorage.getItem("tema");
    if (t === "escuro" || (!t && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.classList.add("dark");
  } catch { /* sem armazenamento */ }
}
