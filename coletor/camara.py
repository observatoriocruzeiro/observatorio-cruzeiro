"""Gastos detalhados da Câmara Municipal de Cruzeiro, a partir dos arquivos de despesa do TCE-SP.

Saída: dados/camara-AAAA.json, um por ano, com:
- total empenhado, liquidado e pago;
- gasto por tipo de despesa (elemento);
- maiores fornecedores (pessoa física aparece só como "Pessoa física", sem nome nem CPF);
- lista de empenhos (exceto folha de pagamento), com histórico, valor empenhado, liquidado e pago.
"""
import csv
import io
import json
import os
import re
import sys
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
MESES = ["", "janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]
FOLHA = re.compile(r"^(3190|3191|339046|339049|339008|339013|339016|339094)")


def num(s):
    try:
        return float(str(s).replace(".", "").replace(",", "."))
    except ValueError:
        return 0.0


def credor(row):
    ident = row.get("identificador_despesa") or ""
    if "FÍSICA" in ident.upper() or "FISICA" in ident.upper():
        return "Pessoa física", "PF"
    nome = re.sub(r"\s+", " ", row.get("ds_despesa") or "").strip()
    nome = re.sub(r"\s*\b\d{11}\b", "", nome)  # MEI com CPF no nome
    return nome, "PJ"


def processar_ano(caminho, ano):
    txt = open(caminho, encoding="latin1").read()
    emp = {}
    ate = 0
    meses = [{"empenhado": 0.0, "liquidado": 0.0, "pago": 0.0} for _ in range(12)]
    for row in csv.DictReader(io.StringIO(txt), delimiter=";"):
        if "MARA" not in (row.get("ds_orgao") or "").upper():
            continue
        ate = max(ate, int(row.get("mes_referencia") or 0))
        nr = (row.get("nr_empenho") or "").strip()
        tp = row.get("tp_despesa") or ""
        v = num(row.get("vl_despesa"))
        mi = int(row.get("mes_referencia") or 1) - 1
        if tp == "Empenhado":
            meses[mi]["empenhado"] += v
        elif tp.startswith("Anula"):
            meses[mi]["empenhado"] -= abs(v)
        elif tp == "Valor Liquidado":
            meses[mi]["liquidado"] += v
        elif tp == "Valor Pago":
            meses[mi]["pago"] += v
        e = emp.get(nr)
        if e is None:
            nome, tipo = credor(row)
            el = row.get("ds_elemento") or ""
            e = emp[nr] = {"nr": nr, "data": "", "credor": nome, "tipo": tipo, "elemento": re.sub(r"^\d+\s*-\s*", "", el).strip().capitalize(),
                           "cod": el[:8], "modalidade": (row.get("ds_modalidade_lic") or "").strip().capitalize(), "historico": "",
                           "empenhado": 0.0, "anulado": 0.0, "liquidado": 0.0, "pago": 0.0}
        if tp == "Empenhado":
            e["empenhado"] += v
            e["data"] = e["data"] or row.get("dt_emissao_despesa") or ""
            h = re.sub(r"\s+", " ", row.get("historico_despesa") or "").strip()
            if len(h) > len(e["historico"]):
                e["historico"] = h
        elif tp.startswith("Anula"):
            e["anulado"] += abs(v)
        elif tp == "Valor Liquidado":
            e["liquidado"] += v
        elif tp == "Valor Pago":
            e["pago"] += v
    if not emp:
        return None
    for e in emp.values():
        for k in ("empenhado", "anulado", "liquidado", "pago"):
            e[k] = round(e[k], 2)
        e["empenhado"] = round(e["empenhado"] - e["anulado"], 2)
        if e["tipo"] == "PF":
            e["historico"] = ""  # o histórico de pagamento a pessoa física pode trazer nome
    tot = {k: round(sum(e[k] for e in emp.values()), 2) for k in ("empenhado", "liquidado", "pago")}
    folha = {k: round(sum(e[k] for e in emp.values() if FOLHA.match(e["cod"])), 2) for k in ("empenhado", "liquidado", "pago")}
    por_el = defaultdict(lambda: {"empenhado": 0.0, "pago": 0.0})
    por_forn = defaultdict(lambda: {"empenhado": 0.0, "pago": 0.0, "n": 0})
    for e in emp.values():
        x = por_el[e["elemento"] or "Outros"]
        x["empenhado"] += e["empenhado"]
        x["pago"] += e["pago"]
        if not FOLHA.match(e["cod"]):
            f = por_forn[e["credor"]]
            f["empenhado"] += e["empenhado"]
            f["pago"] += e["pago"]
            f["n"] += 1
    elementos = sorted(({"nome": k, "empenhado": round(v["empenhado"], 2), "pago": round(v["pago"], 2)} for k, v in por_el.items()), key=lambda x: -x["empenhado"])
    fornecedores = sorted(({"nome": k, "empenhado": round(v["empenhado"], 2), "pago": round(v["pago"], 2), "empenhos": v["n"]} for k, v in por_forn.items() if k != "Pessoa física"), key=lambda x: -x["empenhado"])[:40]
    pf = por_forn.get("Pessoa física")
    lista = [{k: e[k] for k in ("nr", "data", "credor", "elemento", "modalidade", "historico", "empenhado", "liquidado", "pago")}
             for e in sorted(emp.values(), key=lambda e: (e["data"][6:10] + e["data"][3:5] + e["data"][:2], e["nr"])) if not FOLHA.match(e["cod"]) and (e["empenhado"] or e["pago"])]
    return {"ano": ano, "ate_mes": ate, "ate_mes_nome": MESES[ate], "total": tot, "folha": folha, "meses": [{k: round(v, 2) for k, v in m.items()} for m in meses[:ate]], "elementos": elementos, "fornecedores": fornecedores,
            "pessoa_fisica": {"empenhado": round(pf["empenhado"], 2), "pago": round(pf["pago"], 2), "empenhos": pf["n"]} if pf else None,
            "empenhos": lista,
            "fonte": "TCE-SP, Portal da Transparência Municipal (arquivo de despesas do município, órgão Câmara Municipal)"}


def main(pasta):
    anos = sorted({int(m.group(1)) for n in os.listdir(pasta) for m in [re.match(r"despesas-cruzeiro-(\d{4})\.csv$", n)] if m})
    for ano in anos:
        try:
            d = processar_ano(os.path.join(pasta, f"despesas-cruzeiro-{ano}.csv"), ano)
        except Exception as e:  # noqa: BLE001
            print(f"câmara {ano}: {e}", file=sys.stderr)
            continue
        if d:
            (RAIZ / f"dados/camara-{ano}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print("câmara", ano, d["ate_mes_nome"], round(d["total"]["empenhado"] / 1e6, 2), "mi,", len(d["empenhos"]), "empenhos")
    idx = sorted(int(p.stem.split("-")[1]) for p in (RAIZ / "dados").glob("camara-20*.json"))
    (RAIZ / "dados/camara-anos.json").write_text(json.dumps({"anos": idx}), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
