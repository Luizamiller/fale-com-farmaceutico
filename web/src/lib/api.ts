export type Papel = "cliente" | "farmaceutico" | "encarregado";
export type Usuario = { id: number; nome: string; email: string; papel: Papel; crf: string | null; crf_uf: string | null; online: boolean };
export type Produto = {
  id: number; nome: string; principio_ativo: string | null; categoria: string; apresentacao: string; preco: number;
  exige_receita: boolean; tarja: string;
};
export type Profissional = { id: number; nome: string; crf: string | null; crf_uf: string | null };
export type Mensagem = {
  id: number; papel_autor: "cliente" | "farmaceutico" | "sistema"; tipo: "texto" | "produto" | "sistema"; conteudo: string;
  produto: Produto | null; criado_em: string; origem?: "humano" | "rascunho_aprovado" | "rascunho_editado";
};
export type Alerta = {
  tipo: string; gravidade: "grave" | "moderada" | "leve"; envolvidos: string[]; efeito: string; conduta: string; fonte: string; chave: string;
};
export type Checagem = {
  versao_base: string; aviso: string; alertas: Alerta[]; nao_reconhecidos: string[];
  medicamentos: { informado: string; principio_ativo: string | null; classes: string[]; origem: "informado" | "produto" | "descricao" }[];
};
export type Rotulado = { id: string; rotulo: string };
export type Triagem = {
  descricao: string; medicamentos: string[]; alergias: string | null; condicoes: Rotulado[]; faixa_etaria: Rotulado | null;
  sinais_alerta: Rotulado[]; checagem?: Checagem; alertas_revisados?: Record<string, { por: string; em: string }>;
};
export type ConversaResumo = {
  id: number; status: "aguardando" | "em_atendimento" | "encerrada" | "emergencia"; tema: string; tema_rotulo: string;
  criado_em: string; encerrado_em: string | null; desfecho: string | null; farmaceutico: Profissional | null;
  produto: Produto | null; ultima_mensagem: string | null; anonimizada: boolean;
  prioridade?: number; espera_min?: number; cliente?: { id: number; primeiro_nome?: string; nome?: string }; alertas_graves?: number; nao_lidas?: number;
};
export type Conversa = ConversaResumo & {
  triagem: Triagem | null; mensagens: Mensagem[];
  resumo?: { motor: string; conteudo: { queixa: string; pontos_de_atencao: string[]; perguntas_sugeridas: string[] }; criado_em: string } | null;
  rascunhos?: { id: number; motor: string; conteudo: string; status: string; criado_em: string }[];
};
export type Opcoes = {
  temas: Rotulado[]; condicoes: Rotulado[]; faixas_etarias: Rotulado[]; sinais_alerta: Rotulado[];
  contatos_emergencia: { nome: string; numero: string; quando: string }[];
};
export type Farmacia = {
  nome: string; endereco: string; responsavel_tecnico: string; farmaceuticos_online: { nome: string; crf: string; crf_uf: string }[];
  na_fila: number; espera_estimada_min: number | null;
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", "X-Requested-With": "fcf-web", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const d = body?.detail;
    throw new ApiError(res.status, typeof d === "string" ? d : "Não foi possível concluir. Tente de novo.");
  }
  return body as T;
}

const post = <T,>(p: string, b?: unknown) => req<T>(p, { method: "POST", body: b === undefined ? undefined : JSON.stringify(b) });

export const api = {
  eu: () => req<Usuario>("/auth/eu"),
  entrar: (email: string, senha: string) => post<Usuario>("/auth/entrar", { email, senha }),
  cadastro: (nome: string, email: string, senha: string) => post<Usuario>("/auth/cadastro", { nome, email, senha }),
  sair: () => post<{ ok: boolean }>("/auth/sair"),
  contasDemo: () => req<{ papel: Papel; nome: string; email: string; senha: string }[]>("/demo/contas"),
  health: () => req<{ status: string; ia: string }>("/health"),
  farmacia: () => req<Farmacia>("/farmacia"),
  produtos: () => req<Produto[]>("/produtos"),
  opcoes: () => req<Opcoes>("/triagem/opcoes"),
  termo: () => req<{ versao: string; texto: string; hash: string }>("/termo"),
  reconhecer: (nome: string) => post<{ informado: string; reconhecido: boolean; principio_ativo: string | null }>("/medicamentos/reconhecer", { nome }),
  abrir: (b: Record<string, unknown>) => post<{ conversa: Conversa; emergencia: boolean; contatos_emergencia: Opcoes["contatos_emergencia"] }>("/conversas", b),
  minhas: () => req<ConversaResumo[]>("/conversas"),
  minha: (id: number) => req<Conversa>(`/conversas/${id}`),
  enviarCliente: (id: number, conteudo: string) => post<Conversa>(`/conversas/${id}/mensagens`, { conteudo }),
  fila: () => req<{ aguardando: ConversaResumo[]; meus: ConversaResumo[]; encerradas: ConversaResumo[] }>("/fila"),
  assumir: (id: number) => post<Conversa>(`/fila/${id}/assumir`),
  atendimento: (id: number) => req<Conversa>(`/atendimentos/${id}`),
  enviarFarma: (id: number, conteudo: string) => post<Conversa>(`/atendimentos/${id}/mensagens`, { conteudo }),
  sugerirProduto: (id: number, produto_id: number, observacao: string) => post<Conversa>(`/atendimentos/${id}/produto`, { produto_id, observacao }),
  gerarRascunho: (id: number) => post<Conversa>(`/atendimentos/${id}/rascunhos`),
  aprovarRascunho: (rid: number, conteudo?: string) => post<Conversa>(`/rascunhos/${rid}/aprovar`, { conteudo }),
  descartarRascunho: (rid: number) => post<Conversa>(`/rascunhos/${rid}/descartar`),
  novoResumo: (id: number) => post<Conversa>(`/atendimentos/${id}/resumo`),
  revisarAlerta: (id: number, chave: string) => post<Conversa>(`/atendimentos/${id}/alertas/revisar`, { chave }),
  encerrar: (id: number, desfecho: string) => post<Conversa>(`/atendimentos/${id}/encerrar`, { desfecho }),
  statusOnline: (online: boolean) => req<{ online: boolean }>("/farmaceutico/status", { method: "PUT", body: JSON.stringify({ online }) }),
  privacidade: () => req<{
    titular: { nome: string; email: string; desde: string }; conversas: number; retencao_dias: number;
    consentimentos: { id: number; finalidade: string; versao_termo: string; concedido_em: string; revogado_em: string | null }[];
  }>("/privacidade"),
  revogar: (id: number) => post<unknown>(`/privacidade/consentimentos/${id}/revogar`),
  excluirConta: () => post<{ ok: boolean }>("/privacidade/excluir"),
  auditoria: (params: { acao?: string; pagina?: number }) => {
    const q = new URLSearchParams();
    if (params.acao) q.set("acao", params.acao);
    q.set("pagina", String(params.pagina ?? 1));
    return req<{
      total: number; pagina: number; por_pagina: number; acoes: string[];
      registros: { id: number; em: string; ator: string; papel: string; acao: string; recurso: string; recurso_id: string | null; detalhes: Record<string, unknown>; hash: string }[];
    }>(`/admin/auditoria?${q}`);
  },
  verificarCadeia: () => req<{ integra: boolean; registros: number; primeiro_invalido: number | null }>("/admin/auditoria/verificar"),
  metricas: () => req<{
    conversas: number; por_status: Record<string, number>; por_tema: { tema: string; n: number }[]; por_desfecho: Record<string, number>;
    emergencias: number; mediana_primeira_resposta_min: number | null; anonimizadas: number;
    rascunhos: { gerados: number; aprovados_sem_edicao: number; editados: number; descartados: number; taxa_aprovacao_sem_edicao: number | null };
    mensagens_farmaceutico_por_origem: Record<string, number>;
  }>("/admin/metricas"),
  retencao: () => post<{ anonimizadas: number }>("/admin/retencao/executar"),
};
