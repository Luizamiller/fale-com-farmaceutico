"""Base de interações (demonstrativa), triagem e minimização de dados."""
from app.ai.assist import redigir
from app.clinical.interactions import checar, reconhecer
from app.clinical.triage import emergencia, prioridade


def test_reconhece_nome_comercial_e_dose():
    assert reconhecer("Marevan 5 mg").principio_ativo == "varfarina"
    assert reconhecer("Puran T4 75mcg").principio_ativo == "levotiroxina"
    assert reconhecer("losartana potássica 50 mg").classes == ["ieca_bra"]
    assert reconhecer("chá de camomila").principio_ativo is None


def test_varfarina_com_aine_e_alerta_grave():
    r = checar(["Marevan"], produto="ibuprofeno")
    assert r["alertas"][0]["gravidade"] == "grave"
    assert "sangramento" in r["alertas"][0]["efeito"]
    assert "validada clinicamente" in r["aviso"]


def test_condicao_clinica_gera_alerta():
    r = checar([], ["suspeita_dengue"], produto="ácido acetilsalicílico")
    assert any(a["tipo"] == "condicao" and a["gravidade"] == "grave" for a in r["alertas"])


def test_duplicidade_terapeutica():
    r = checar(["Tylenol", "paracetamol 750"])
    assert r["alertas"][0]["tipo"] == "duplicidade"


def test_nao_reconhecido_fica_para_revisao_manual():
    assert checar(["remédio da farmácia de manipulação"])["nao_reconhecidos"] == ["remédio da farmácia de manipulação"]


def test_alertas_ordenados_por_gravidade():
    r = checar(["Puran T4", "carbonato de cálcio", "Marevan"], produto="ibuprofeno")
    gravidades = [a["gravidade"] for a in r["alertas"]]
    assert gravidades == sorted(gravidades, key=["grave", "moderada", "leve"].index)


def test_sinais_de_alerta_e_prioridade():
    assert emergencia(["dor_peito"]) and not emergencia(["inexistente"])
    assert prioridade(["falta_ar"], [], None, []) == 3
    assert prioridade([], ["gestante"], None, []) == 2
    assert prioridade([], [], "adulto", [{"gravidade": "leve"}]) == 1
    assert prioridade([], [], "adulto", []) == 0


def test_redacao_remove_identificadores():
    t = redigir("Sou Ana Ribeiro, CPF 123.456.789-09, tel (11) 98765-4321, ana@x.com, Rua Harmonia, 180", ["Ana Ribeiro"])
    for proibido in ("Ana", "Ribeiro", "123.456", "98765", "ana@x.com", "Harmonia"):
        assert proibido not in t


def test_medicamento_citado_na_descricao_entra_na_checagem():
    r = checar(["varfarina"], texto="Posso tomar ibuprofeno para dor nas costas?")
    assert r["alertas"] and r["alertas"][0]["envolvidos"][1] == "ibuprofeno"
    assert r["medicamentos"][1]["origem"] == "descricao"
