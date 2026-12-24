"""Contratos e licitações da Câmara Municipal (Portal da Transparência, entidade 1 = Câmara).

Saída: dados/camara-contratos-AAAA.json e dados/camara-licitacoes-AAAA.json.
Pessoa física aparece só como "Pessoa física" (sem nome nem CPF).
Uso: python3 coletor/camara_contratos.py [ano | ano1-ano2]   (padrão: ano atual; em janeiro, também o anterior)
"""
import json
import os
import re
import sys
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import coletar  # noqa: E402

ID = 1
SAIDA = coletar.SAIDA


def contratos(ano):
    try:
        L = coletar.coletar_contratos(ID, ano)
    except Exception as e:  # noqa: BLE001
        print(f"câmara contratos {ano}: {e}", file=sys.stderr)
        return None
    for c in L:
        if c.get("pessoa_fisica"):
            c["contratado"] = "Pessoa física"
            c["cnpj"] = None
    return L


def licitacoes(ano, ctr):
    L = coletar.coletar_licitacoes(ID, ano)
    if L is None:
        return []
    por = {}
    for c in ctr or []:
        k = re.sub(r"\s+", "", c.get("processo") or "")
        if k:
            por.setdefault(k, []).append({k2: c.get(k2) for k2 in ("numero", "contratado", "valor_total", "assinatura", "pdf")})
    for i in L:
        i["contratos"] = por.get(i["processo"], [])
        for v in i.get("vencedores") or []:
            if v.get("pessoa_fisica"):
                v["nome"] = "Pessoa física"
                v["cnpj"] = None
    return L


def main(anos):
    agora = datetime.now(coletar.BRT).strftime("%Y-%m-%dT%H:%M:%S-03:00")
    for ano in anos:
        ctr = contratos(ano)
        if ctr is not None:
            with open(os.path.join(SAIDA, f"camara-contratos-{ano}.json"), "w", encoding="utf-8") as fh:
                json.dump({"ano": ano, "atualizado_em": agora, "fonte": coletar.PORTAL, "contratos": ctr}, fh, ensure_ascii=False, separators=(",", ":"))
        lic = licitacoes(ano, ctr)
        with open(os.path.join(SAIDA, f"camara-licitacoes-{ano}.json"), "w", encoding="utf-8") as fh:
            json.dump({"ano": ano, "atualizado_em": agora, "fonte": coletar.PORTAL, "licitacoes": lic}, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"câmara {ano}: {len(ctr or [])} contratos, {len(lic)} licitações")


if __name__ == "__main__":
    hoje = datetime.now(coletar.BRT)
    arg = sys.argv[1] if len(sys.argv) > 1 else ""
    if "-" in arg:
        a, b = arg.split("-")
        anos = list(range(int(a), int(b) + 1))
    elif arg:
        anos = [int(arg)]
    else:
        anos = [hoje.year - 1, hoje.year] if hoje.month == 1 else [hoje.year]
    main(anos)
