import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";

import { Button } from "@/components/ui/primitives";
import { api, type Papel } from "@/lib/api";
import { HOME, useEu } from "@/lib/auth";

const ROTULO: Record<Papel, string> = { cliente: "Cliente", farmaceutico: "Farmacêutico", encarregado: "Encarregada de dados" };

export function LoginPage() {
  const { data: eu } = useEu();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [modo, setModo] = useState<"entrar" | "cadastro">("entrar");
  const [form, setForm] = useState({ nome: "", email: "", senha: "" });
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const { data: demo } = useQuery({ queryKey: ["demo"], queryFn: api.contasDemo, retry: false });

  if (eu) return <Navigate to={params.get("voltar") || HOME[eu.papel]} replace />;

  const entrar = async (email: string, senha: string, nome?: string) => {
    setErro(null);
    setEnviando(true);
    try {
      const u = nome ? await api.cadastro(nome, email, senha) : await api.entrar(email, senha);
      qc.setQueryData(["eu"], u);
      navigate(params.get("voltar") || HOME[u.papel], { replace: true });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0d2b28] p-12 text-[#e6f1ef] lg:flex">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold">
          <span className="grid size-7 place-items-center rounded-[7px] bg-[#e6f1ef] text-[#0d2b28]">+</span>
          Fale com o Farmacêutico
        </div>
        <div className="max-w-[460px]">
          <p className="text-[34px] leading-[1.15] font-semibold tracking-[-0.02em]">
            A pergunta que se fazia no balcão, agora dentro do app — respondida por um farmacêutico habilitado.
          </p>
          <ul className="mt-10 space-y-4 text-[14px] text-[#b5ccc8]">
            <li className="flex gap-3"><span className="mt-2 size-1 shrink-0 rounded-full bg-[#6fd0c3]" />A IA organiza a triagem e sugere rascunhos. Quem responde é sempre o profissional, identificado por nome e CRF.</li>
            <li className="flex gap-3"><span className="mt-2 size-1 shrink-0 rounded-full bg-[#6fd0c3]" />Dados de saúde só com consentimento específico, revogável a qualquer momento.</li>
            <li className="flex gap-3"><span className="mt-2 size-1 shrink-0 rounded-full bg-[#6fd0c3]" />Cada acesso a dado clínico fica registrado numa trilha de auditoria verificável.</li>
          </ul>
        </div>
        <p className="text-[12px] text-[#7fa29c]">Projeto de portfólio. Farmácia, pessoas e registros profissionais são fictícios.</p>
        <svg aria-hidden className="pointer-events-none absolute -right-24 -bottom-24 size-[420px] text-[#14403b]" viewBox="0 0 100 100">
          <path d="M40 10h20v30h30v20H60v30H40V60H10V40h30z" fill="currentColor" />
        </svg>
      </aside>

      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-[400px]">
          <h1 className="text-[26px]">{modo === "entrar" ? "Entrar" : "Criar conta"}</h1>
          <p className="mt-1 text-ink-2">{modo === "entrar" ? "Use sua conta para continuar." : "Leva menos de um minuto."}</p>
          <form className="mt-8 space-y-4" onSubmit={(e) => { e.preventDefault(); entrar(form.email, form.senha, modo === "cadastro" ? form.nome : undefined); }}>
            {modo === "cadastro" && <Campo id="nome" rotulo="Nome" valor={form.nome} onChange={(v) => setForm({ ...form, nome: v })} autoComplete="name" />}
            <Campo id="email" rotulo="E-mail" tipo="email" valor={form.email} onChange={(v) => setForm({ ...form, email: v })} autoComplete="email" />
            <Campo id="senha" rotulo="Senha" tipo="password" valor={form.senha} onChange={(v) => setForm({ ...form, senha: v })}
              autoComplete={modo === "entrar" ? "current-password" : "new-password"} dica={modo === "cadastro" ? "Pelo menos 10 caracteres." : undefined} />
            {erro && <p role="alert" className="rounded-[8px] bg-danger-wash px-3 py-2 text-[13px] text-danger">{erro}</p>}
            <Button type="submit" variant="accent" size="lg" className="w-full" disabled={enviando}>
              {enviando ? <LoaderCircle className="size-4 animate-spin" /> : null}
              {modo === "entrar" ? "Entrar" : "Criar conta"}
            </Button>
          </form>
          <p className="mt-4 text-[13px] text-ink-2">
            {modo === "entrar" ? "Ainda não tem conta? " : "Já tem conta? "}
            <button className="font-medium text-accent-ink hover:underline" onClick={() => { setModo(modo === "entrar" ? "cadastro" : "entrar"); setErro(null); }}>
              {modo === "entrar" ? "Criar conta de cliente" : "Entrar"}
            </button>
          </p>

          {demo && (
            <section className="mt-10 border-t border-line pt-6" aria-labelledby="demo-h">
              <h2 id="demo-h" className="eyebrow flex items-center gap-1.5"><ShieldCheck className="size-3.5" /> Contas de demonstração</h2>
              <ul className="mt-3 divide-y divide-line rounded-[10px] border border-line bg-surface">
                {demo.map((c) => (
                  <li key={c.email}>
                    <button onClick={() => entrar(c.email, c.senha)} disabled={enviando}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-medium">{c.nome}</span>
                        <span className="block text-[12px] text-ink-3">{ROTULO[c.papel]}</span>
                      </span>
                      <ArrowRight className="size-4 text-ink-3" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-ink-3">Disponível só no ambiente de desenvolvimento.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function Campo({ id, rotulo, valor, onChange, tipo = "text", autoComplete, dica }: {
  id: string; rotulo: string; valor: string; onChange: (v: string) => void; tipo?: string; autoComplete?: string; dica?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-medium">{rotulo}</label>
      <input id={id} type={tipo} value={valor} required autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 h-10 w-full rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 outline-none transition-colors focus:border-accent" />
      {dica && <p className="mt-1 text-[12px] text-ink-3">{dica}</p>}
    </div>
  );
}
