"""Fluxos ponta a ponta: consentimento, triagem, fila, humano no circuito, RBAC, LGPD e auditoria."""
from app.db import SessionLocal
from app.models import Auditoria

from .conftest import H, entrar


def _termo(c):
    t = c.get("/api/termo").json()
    return {"versao_termo": t["versao"], "hash_termo": t["hash"]}


def _abrir(c, **extra):
    corpo = {"tema": "interacao", "descricao": "Uso varfarina, posso tomar ibuprofeno para dor nas costas?",
             "medicamentos": ["varfarina 5 mg"], "consentimento": True, **_termo(c), **extra}
    return c.post("/api/conversas", json=corpo)


def test_sem_consentimento_nao_abre(cliente):
    assert _abrir(cliente, consentimento=False).status_code == 422


def test_termo_desatualizado_e_recusado(cliente):
    assert _abrir(cliente, hash_termo="x" * 64).status_code == 409


def test_cliente_nao_ve_alertas_resumo_nem_rascunhos(cliente):
    r = _abrir(cliente)
    assert r.status_code == 201
    conv = r.json()["conversa"]
    assert "checagem" not in conv["triagem"] and "resumo" not in conv and "rascunhos" not in conv


def test_sinal_de_alerta_vira_emergencia_com_contatos(cliente):
    r = _abrir(cliente, sinais_alerta=["dor_peito"]).json()
    assert r["emergencia"] and r["conversa"]["status"] == "emergencia"
    assert any(c["numero"] == "192" for c in r["contatos_emergencia"])


def test_humano_no_circuito_ponta_a_ponta(cliente, farma):
    cid = _abrir(cliente).json()["conversa"]["id"]
    fila = farma.get("/api/fila").json()
    assert any(c["id"] == cid for c in fila["aguardando"])

    # antes de assumir, não dá para gerar rascunho nem responder
    assert farma.post(f"/api/atendimentos/{cid}/rascunhos").status_code == 403
    at = farma.post(f"/api/fila/{cid}/assumir").json()
    assert at["triagem"]["checagem"]["alertas"][0]["gravidade"] == "grave"
    assert at["resumo"]["motor"] == "modelo_deterministico"

    at = farma.post(f"/api/atendimentos/{cid}/rascunhos").json()
    rascunho = at["rascunhos"][0]
    assert rascunho["status"] == "pendente"
    # o rascunho ainda não existe para o cliente
    msgs = cliente.get(f"/api/conversas/{cid}").json()["mensagens"]
    assert all(m["conteudo"] != rascunho["conteudo"] for m in msgs)

    at = farma.post(f"/api/rascunhos/{rascunho['id']}/aprovar", json={"conteudo": rascunho["conteudo"] + " Fico no aguardo."}).json()
    enviada = at["mensagens"][-1]
    assert enviada["origem"] == "rascunho_editado" and enviada["papel_autor"] == "farmaceutico"
    assert farma.post(f"/api/rascunhos/{rascunho['id']}/aprovar", json={}).status_code == 409  # não reaprova

    visto = cliente.get(f"/api/conversas/{cid}").json()["mensagens"][-1]
    assert visto["conteudo"].endswith("Fico no aguardo.") and "origem" not in visto

    # encerrar exige revisar alertas graves
    assert farma.post(f"/api/atendimentos/{cid}/encerrar", json={"desfecho": "orientado"}).status_code == 409
    chave = at["triagem"]["checagem"]["alertas"][0]["chave"]
    farma.post(f"/api/atendimentos/{cid}/alertas/revisar", json={"chave": chave})
    assert farma.post(f"/api/atendimentos/{cid}/encerrar", json={"desfecho": "encaminhado_medico"}).json()["status"] == "encerrada"


def test_outro_farmaceutico_nao_assume_nem_age(cliente, farma, farma2):
    cid = _abrir(cliente).json()["conversa"]["id"]
    farma.post(f"/api/fila/{cid}/assumir")
    assert farma2.post(f"/api/fila/{cid}/assumir").status_code == 409
    assert farma2.get(f"/api/atendimentos/{cid}").status_code == 403
    assert farma2.post(f"/api/atendimentos/{cid}/mensagens", json={"conteudo": "oi"}).status_code == 403


def test_rbac(cliente, farma, dpo, anonimo):
    assert anonimo.get("/api/fila").status_code == 401
    assert cliente.get("/api/fila").status_code == 403
    assert farma.get("/api/admin/auditoria").status_code == 403
    assert dpo.get("/api/fila").status_code == 403
    assert dpo.post("/api/conversas", json={}).status_code in (403, 422)
    assert dpo.get("/api/admin/metricas").status_code == 200


def test_csrf_exige_cabecalho(anonimo):
    r = anonimo.post("/api/auth/entrar", json={"email": "helena@demo.bemviver.app", "senha": "farma-demo-2026"})
    assert r.status_code == 403


def test_limite_de_tentativas_de_login(anonimo):
    for _ in range(5):
        anonimo.post("/api/auth/entrar", json={"email": "x@y.com", "senha": "errada"}, headers=H)
    assert anonimo.post("/api/auth/entrar", json={"email": "x@y.com", "senha": "errada"}, headers=H).status_code == 429


def test_revogar_consentimento_anonimiza(cliente):
    cid = _abrir(cliente).json()["conversa"]["id"]
    painel = cliente.get("/api/privacidade").json()
    consent = next(c for c in painel["consentimentos"] if not c["revogado_em"])
    cliente.post(f"/api/privacidade/consentimentos/{consent['id']}/revogar")
    conv = cliente.get(f"/api/conversas/{cid}").json()
    assert conv["anonimizada"] and conv["triagem"]["descricao"] == "[removido]" and conv["status"] == "encerrada"


def test_exportar_dados(cliente):
    r = cliente.get("/api/privacidade/exportar")
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    assert r.json()["titular"]["email"] == "cliente@demo.bemviver.app"


def test_excluir_conta(anonimo):
    anonimo.post("/api/auth/cadastro", json={"nome": "Teste Exclusão", "email": "exclui@exemplo.com", "senha": "senha-longa-123"}, headers=H)
    assert anonimo.post("/api/privacidade/excluir", headers=H).json()["ok"]
    r = anonimo.post("/api/auth/entrar", json={"email": "exclui@exemplo.com", "senha": "senha-longa-123"}, headers=H)
    assert r.status_code == 401


def test_auditoria_integra_e_detecta_adulteracao(dpo, cliente):
    _abrir(cliente)
    assert dpo.get("/api/admin/auditoria/verificar").json()["integra"] is True
    regs = dpo.get("/api/admin/auditoria").json()["registros"]
    trilha = str([r["detalhes"] for r in regs]).lower()
    for clinico in ("descricao", "varfarina", "ibuprofeno", "marevan"):  # sem conteúdo clínico na trilha
        assert clinico not in trilha
    with SessionLocal() as db:
        alvo = db.query(Auditoria).order_by(Auditoria.id).offset(2).first()
        original = dict(alvo.detalhes)
        alvo.detalhes = {"adulterado": True}
        db.commit()
        v = dpo.get("/api/admin/auditoria/verificar").json()
        assert v["integra"] is False and v["primeiro_invalido"] == alvo.id
        alvo.detalhes = original
        db.commit()
    assert dpo.get("/api/admin/auditoria/verificar").json()["integra"] is True


def test_visualizacao_de_dados_clinicos_fica_registrada(cliente, farma, dpo):
    cid = _abrir(cliente).json()["conversa"]["id"]
    farma.get(f"/api/atendimentos/{cid}")
    regs = dpo.get("/api/admin/auditoria", params={"acao": "dados_clinicos_visualizados"}).json()["registros"]
    assert any(r["recurso_id"] == str(cid) for r in regs)


def test_cliente_novo_e_seed_de_demo(anonimo):
    r = anonimo.post("/api/auth/cadastro", json={"nome": "Nova Pessoa", "email": "nova@exemplo.com", "senha": "curta"}, headers=H)
    assert r.status_code == 422  # senha mínima de 10 caracteres
    assert len(anonimo.get("/api/demo/contas").json()) == 4
    entrar(anonimo, "dpo@demo.bemviver.app", "dpo-demo-2026")
