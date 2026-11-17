# Segurança, LGPD e o papel da IA

## Fluxo de dados

1. **Triagem (cliente).** Tema, descrição, medicamentos, alergias, condições, faixa etária e sinais de alerta. O consentimento é registrado em `consentimentos` com a versão e o SHA-256 do termo exibido. Se o termo mudou desde que a página foi carregada, a API recusa (409) e pede nova leitura.
2. **Checagem determinística.** `clinical/interactions.py` normaliza nomes comerciais e genéricos, reconhece medicamentos citados na descrição, expande classes (AINE, IECA/BRA, ISRS…) e cruza pares e condições. O resultado fica em `triagens.checagem` e só é servido ao farmacêutico.
3. **Resumo (IA).** `ai/assist.py` monta um contexto clínico **sem identificadores** (`redigir` remove nome, e-mail, CPF, telefone e endereço). Com chave, o Claude devolve JSON validado; sem chave ou em falha, um resumo determinístico é usado.
4. **Atendimento.** O farmacêutico assume (registro de auditoria), lê (registro `dados_clinicos_visualizados`), pede rascunho, edita ou aprova. Só a aprovação gera `mensagens` com `origem` rastreável.
5. **Encerramento.** Exige revisão dos alertas graves e um desfecho. A partir daí corre o prazo de retenção.

## Matriz de acesso

| Recurso | Cliente | Farmacêutico | Encarregado |
|---|---|---|---|
| Abrir conversa / conversar | próprias | — | — |
| Triagem sem alertas | própria | — | — |
| Alertas, resumo, rascunhos | — | atendimentos da farmácia; ação só nos atribuídos | — |
| Fila | — | da própria farmácia | — |
| Consentimentos, exportar, excluir | próprios | — | — |
| Indicadores e auditoria | — | — | sim (sem conteúdo clínico) |

## Trilha de auditoria

`hash = SHA-256(hash_anterior, em, ator, papel, acao, recurso, recurso_id, detalhes)`. `verificar()` recalcula do primeiro ao último registro e devolve o primeiro inválido. Os `detalhes` nunca contêm texto clínico nem nomes de medicamentos (o alerta revisado é registrado por um identificador opaco) — há teste para isso.

## O que a IA pode e não pode fazer

| Pode | Não pode |
|---|---|
| Resumir a triagem para o farmacêutico | Falar diretamente com o paciente |
| Sugerir perguntas que faltam | Diagnosticar ou prescrever |
| Redigir um rascunho para revisão | Enviar mensagem sem aprovação de um farmacêutico atribuído |
| — | Receber nome, e-mail, CPF, telefone ou endereço |

## Riscos conhecidos e próximos passos

- Base de interações demonstrativa → substituir por compêndio licenciado e processo de curadoria.
- Redação de identificadores por expressões regulares → pode deixar passar formatos incomuns; complementar com um modelo de reconhecimento de entidades.
- Rate limit em memória → mover para Redis.
- Auditoria detectável, não imutável → armazenar os selos em mídia WORM ou ancorá-los externamente.
- Relatório de impacto à proteção de dados (RIPD) e revisão jurídica do termo antes de qualquer uso real.
