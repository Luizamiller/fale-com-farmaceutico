# Fale com o Farmacêutico

[![Testes](https://github.com/Luizamiller/fale-com-farmaceutico/actions/workflows/testes.yml/badge.svg)](https://github.com/Luizamiller/fale-com-farmaceutico/actions/workflows/testes.yml)

<p>
  <a href="https://luizamiller.github.io/fale-com-farmaceutico/"><img alt="Abrir a demonstração online" src="https://img.shields.io/badge/demonstra%C3%A7%C3%A3o-abrir%20no%20navegador-1F6B5C?style=for-the-badge"></a>
  <a href="#como-rodar"><img alt="Como rodar" src="https://img.shields.io/badge/rodar-localmente-444?style=for-the-badge"></a>
</p>

**Acesso na demonstração:** Entre como cliente (`cliente@demo.bemviver.app` / `cliente-demo-2026`) ou como farmacêutica (`helena@demo.bemviver.app` / `farma-demo-2026`); as contas de teste também aparecem na tela de login.

Atendimento farmacêutico digital para farmácias em apps de delivery: o cliente tira dúvidas com o **farmacêutico responsável da loja** antes de comprar. A IA organiza a triagem, cruza interações e sugere rascunhos — **quem responde é sempre o profissional**, identificado por nome e CRF.

> Projeto de portfólio, sem vínculo com nenhuma empresa. Farmácia, pessoas e registros profissionais são fictícios.
> **A base de interações é demonstrativa e não validada clinicamente.** Nada aqui deve ser usado como orientação de saúde.


<img src="docs/telas/01-entrar.webp" alt="Entrada, com as contas de demonstração">

## O problema

No balcão, o cliente pergunta: *"posso tomar isso junto com meu remédio de pressão?"*. No delivery, essa conversa some. O cliente compra sem orientação ou desiste; a farmácia perde o seu maior diferencial; e o farmacêutico, obrigatório em toda farmácia, fica fora da jornada digital.

## O produto

Três experiências, com papéis e permissões distintas:

| Perfil | O que faz |
|---|---|
| **Cliente** | Vê o farmacêutico de plantão e a espera estimada, abre uma dúvida (geral ou sobre um produto), passa por uma triagem em 5 etapas com consentimento LGPD, conversa e recebe sugestões de produto. Gerencia consentimentos, exporta os dados e pode excluir a conta. |
| **Farmacêutico** | Console com fila priorizada (sinais de alerta, interações graves, grupos vulneráveis, tempo de espera), resumo da triagem, checagem de interações, rascunhos de resposta para revisar, sugestão de produto e encerramento com desfecho. |
| **Encarregado de dados** | Indicadores do serviço (sem conteúdo clínico), trilha de auditoria com verificação de integridade e execução da política de retenção. |

## Humano no circuito — garantido no servidor

A IA **apoia**; não decide nem fala com o paciente.

- **Resumo da triagem** e **alertas de interação** só existem na visão do farmacêutico. A API do cliente nunca os devolve.
- **Rascunhos** nascem como `pendente`. O único caminho até o paciente é `POST /api/rascunhos/{id}/aprovar`, permitido apenas ao farmacêutico **atribuído** à conversa. Cada mensagem guarda a origem (`humano`, `rascunho_aprovado`, `rascunho_editado`) e a aprovação vai para a auditoria.
- **Alertas graves** precisam ser marcados como revisados antes de encerrar o atendimento.
- **Sinais de alerta** (dor no peito, falta de ar, sinais de AVC, reação alérgica grave, intoxicação…) interrompem a triagem e mostram na hora SAMU 192, Disque-Intoxicação e CVV, antes de qualquer coisa. A conversa entra no topo da fila.
- Sem chave da Anthropic, resumo e rascunhos vêm de modelos de texto determinísticos, rotulados como tal.

## Privacidade, LGPD e segurança

| Requisito | Implementação |
|---|---|
| Base legal para dado sensível (art. 11, I) | Consentimento específico e destacado, com versão e hash do termo gravados; termo desatualizado é recusado |
| Revogação (art. 8º, §5º) | Encerra e anonimiza as conversas ligadas ao consentimento |
| Acesso e portabilidade (art. 18, II e V) | Exportação em JSON de tudo que está associado ao titular |
| Eliminação (art. 18, VI) | Anonimiza conta e conversas; a trilha de auditoria permanece, sem conteúdo clínico |
| Minimização | Antes de qualquer chamada externa de IA, nome, e-mail, CPF, telefone e endereço são removidos |
| Retenção | Conversas encerradas são anonimizadas após 180 dias (configurável) |
| Rastreabilidade | Trilha somente-acréscimo encadeada por SHA-256; cada abertura de dado clínico gera registro; a verificação aponta o primeiro registro adulterado |
| Controle de acesso | RBAC por rota (cliente, farmacêutico, encarregado); farmacêutico só age em atendimentos que assumiu |
| Autenticação | Argon2 para senhas, JWT em cookie `httpOnly` + `SameSite=Strict`, cabeçalho anti-CSRF, limite de tentativas de login |
| Cabeçalhos | `no-store` em respostas da API, `nosniff`, `X-Frame-Options: DENY` |

Detalhes e limites em [`docs/SEGURANCA_E_LGPD.md`](docs/SEGURANCA_E_LGPD.md).

## Arquitetura

```
fale-com-farmaceutico/
├── backend/                 FastAPI · SQLAlchemy 2 · Alembic · SQLite (local) / Postgres (produção)
│   ├── app/
│   │   ├── clinical/        checagem de interações (base demonstrativa) e triagem
│   │   ├── ai/              resumo e rascunhos (Claude ou determinístico) + redação de identificadores
│   │   ├── api/             auth, público, conversas (cliente e farmacêutico), privacidade e governança
│   │   ├── audit.py         trilha encadeada por hash
│   │   ├── security.py      Argon2, JWT, RBAC, CSRF, limite de login
│   │   └── seed.py          farmácia, contas e conversas de demonstração
│   ├── data/                interacoes.json · termo_consentimento.md
│   └── tests/               24 testes: clínico, humano no circuito, RBAC, LGPD, auditoria
└── web/                     React 19 · TypeScript · Vite · Tailwind 4 · Radix · TanStack Query/Table · Motion
    ├── src/pages/           login, cliente (início, triagem, conversa, privacidade), console, governança
    └── e2e/                 Playwright: triagem → rascunho → aprovação; emergência; auditoria
```

## Telas

**Cliente: farmacêutico de plantão, conversas e dúvidas sobre produtos**

<img src="docs/telas/02-cliente-inicio.webp" alt="Cliente: farmacêutico de plantão, conversas e dúvidas sobre produtos">

**Triagem em 5 etapas: o assunto da dúvida**

<img src="docs/telas/03-triagem-tema.webp" alt="Triagem em 5 etapas: o assunto da dúvida">

**Consentimento específico para dados de saúde (LGPD)**

<img src="docs/telas/04-triagem-consentimento-lgpd.webp" alt="Consentimento específico para dados de saúde (LGPD)">

**Farmacêutico: fila priorizada por sinais de alerta, interações graves e espera**

<img src="docs/telas/05-farmaceutico-fila.webp" alt="Farmacêutico: fila priorizada por sinais de alerta, interações graves e espera">

**Checagem de interações e rascunho da IA, que só sai com aprovação**

<img src="docs/telas/06-farmaceutico-interacoes-e-rascunho.webp" alt="Checagem de interações e rascunho da IA, que só sai com aprovação">

**O cliente recebe a resposta, identificada por nome e CRF**

<img src="docs/telas/07-cliente-resposta-do-farmaceutico.webp" alt="O cliente recebe a resposta, identificada por nome e CRF">

**Privacidade: consentimentos, exportação e exclusão dos dados**

<img src="docs/telas/08-cliente-privacidade.webp" alt="Privacidade: consentimentos, exportação e exclusão dos dados">

**Encarregado de dados: indicadores sem conteúdo clínico e trilha de auditoria verificável**

<img src="docs/telas/09-encarregado-de-dados.webp" alt="Encarregado de dados: indicadores sem conteúdo clínico e trilha de auditoria verificável">

## Demonstração online

<https://luizamiller.github.io/fale-com-farmaceutico/> é um site estático no GitHub Pages, mas a lógica não foi reescrita: **o próprio backend FastAPI roda dentro do navegador**, no [Pyodide](https://pyodide.org) (Python em WebAssembly), num Web Worker. As chamadas a `/api` do frontend são desviadas para ele (`web/src/demo/`).

- Banco SQLite em memória, criado com os dados de exemplo a cada carregamento; recarregar a página volta tudo ao início.
- Sem servidor e sem chaves: a IA de rascunho usa o modo determinístico.
- A primeira visita baixa o Python e as bibliotecas (alguns segundos); depois o navegador guarda em cache.
- Gerar de novo: `cd web && pnpm build:demo` (empacota o backend em `public/demo/backend.zip` e faz o build com a base do GitHub Pages).

## Como rodar

Pré-requisitos: Python 3.12 com [uv](https://docs.astral.sh/uv/) e Node 22 com pnpm.

```bash
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.seed          # farmácia, contas e conversas fictícias
uv run uvicorn app.main:app --port 8103
```

```bash
cd web
pnpm install
pnpm dev                           # http://localhost:5103
```

Na tela de entrada (só em desenvolvimento) há atalhos para as contas de demonstração:

| Perfil | E-mail | Senha |
|---|---|---|
| Cliente | `cliente@demo.bemviver.app` | `cliente-demo-2026` |
| Farmacêutico | `helena@demo.bemviver.app` · `rafael@demo.bemviver.app` | `farma-demo-2026` |
| Encarregada de dados | `dpo@demo.bemviver.app` | `dpo-demo-2026` |

Testes:

```bash
cd backend && uv run pytest
cd web && pnpm typecheck && pnpm test && pnpm build
cd web && PLAYWRIGHT_CHANNEL=msedge pnpm test:e2e
```

Produção: `JWT_SECRET=... docker compose up --build` (http://localhost:8000). Fora do ambiente de desenvolvimento a API se recusa a subir sem `JWT_SECRET`, e o atalho de contas de demonstração é desativado.

## Limitações

- **A base de interações é ilustrativa** (cerca de 20 pares e 6 regras por condição). Um produto real usaria um compêndio licenciado, atualizado e com curadoria farmacêutica, e passaria por validação clínica e regulatória.
- Não há integração com receita digital, sistema da farmácia ou verificação de CRF junto ao conselho.
- O chat usa atualização periódica (polling a cada 3–4 s), não WebSocket.
- O limite de tentativas de login é em memória (um processo); em produção, usar Redis ou o gateway.
- A trilha de auditoria torna adulterações detectáveis, mas não impede quem administra o banco de apagá-la; produção pediria armazenamento WORM ou ancoragem externa dos selos.
- A qualidade do resumo e dos rascunhos com o Claude ainda não foi medida com farmacêuticos.

## Outros projetos

- **UMAMI** — app de delivery com sacola de até quatro lojas, entrega combinada e assistente que monta o pedido. [Demonstração](https://luizamiller.github.io/umami/) · [Código](https://github.com/Luizamiller/umami)
- **Às Sábias Reflexões** — acervo do podcast com IA: do vídeo à transcrição, 8 peças revisadas e assistente com citações. [Demonstração](https://luizamiller.github.io/sabias-reflexoes-ia/) · [Código](https://github.com/Luizamiller/sabias-reflexoes-ia)
- **Panorama Delivery** — análise de 406 mil restaurantes do iFood, transformada em plataforma interativa. [Demonstração](https://luizamiller.github.io/analise-restaurantes-ifood/) · [Código](https://github.com/Luizamiller/analise-restaurantes-ifood)

---

**Autora:** Luiza Miller, farmacêutica e mestra em ciências, estudante de Análise e Desenvolvimento de Sistemas · [LinkedIn](https://linkedin.com/in/luiza-miller)

