"""Pessoal da Câmara: quantos e quanto ganham, por cargo (sem nomes), e série mensal por tipo de vínculo.

Fonte: Portal da Transparência do município, remunerações, entidade 1 (Câmara Municipal).
Saída: dados/camara-pessoal.json
"""
import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARQ = RAIZ / "dados/camara-pessoal.json"
URL = "https://pmcruzeiro.geosiap.net.br/pmcruzeiro/websis/portal_transparencia/financeiro/contas_publicas/lai_remuneracoes_api.php?flag=remuneracao&entidade=1&competencia={m:02d}/{a}"
TIPO = {"AG": "agentes", "CC": "comissionados", "EF": "efetivos", "APOSENT": "aposentados"}


def baixar(a, m):
    req = urllib.request.Request(URL.format(a=a, m=m), headers={"User-Agent": "ObservatorioCidadaoCruzeiro/1.0"})
    with urllib.request.urlopen(req, timeout=90) as r:
        d = json.loads(r.read().decode("utf-8"))
    return d.get("data") or []


def tipo(ref):
    ref = (ref or "").upper()
    for k, v in TIPO.items():
        if ref.endswith(k) or ref.startswith(k):
            return v
    return "outros"


def resumo(L):
    t = {}
    for x in L:
        k = tipo(x.get("referencia"))
        z = t.setdefault(k, {"qtd": 0, "custo": 0.0})
        z["qtd"] += 1
        z["custo"] = round(z["custo"] + float(x.get("remuneracao") or 0), 2)
    return t


def main():
    ant = json.loads(ARQ.read_text(encoding="utf-8")) if ARQ.exists() else {"serie": []}
    serie = {s["competencia"]: s for s in ant.get("serie", [])}
    hoje = date.today()
    meses = []
    a, m = 2021, 1
    while (a, m) < (hoje.year, hoje.month):
        meses.append((a, m))
        m += 1
        if m > 12:
            a, m = a + 1, 1
    ultimo = None
    for a, m in meses:
        comp = f"{a}-{m:02d}"
        if comp in serie and (a, m) < meses[-3]:
            continue
        try:
            L = baixar(a, m)
        except Exception as e:  # noqa: BLE001
            print(f"câmara pessoal {comp}: {e}", file=sys.stderr)
            continue
        if not L:
            continue
        serie[comp] = {"competencia": comp, **resumo(L)}
        ultimo = (comp, L)
    if ultimo is None:
        # pega o último mês com dados para o retrato
        for a, m in reversed(meses[-3:]):
            try:
                L = baixar(a, m)
            except Exception:  # noqa: BLE001
                L = []
            if L:
                ultimo = (f"{a}-{m:02d}", L)
                break
    retrato = ant.get("retrato")
    if ultimo:
        comp, L = ultimo
        linhas = {}
        for x in L:
            cargo = re.sub(r"\s+", " ", (x.get("cargo") or "").strip()).rstrip(".")
            k = (cargo, tipo(x.get("referencia")))
            z = linhas.setdefault(k, {"cargo": cargo, "tipo": k[1], "qtd": 0, "min": None, "max": None, "total": 0.0})
            v = float(x.get("remuneracao") or 0)
            z["qtd"] += 1
            z["total"] = round(z["total"] + v, 2)
            z["min"] = v if z["min"] is None else min(z["min"], v)
            z["max"] = v if z["max"] is None else max(z["max"], v)
        retrato = {"competencia": comp, "linhas": sorted(linhas.values(), key=lambda z: -z["total"]), "resumo": resumo(L)}
    ARQ.write_text(json.dumps({"fonte": "Portal da Transparência do município, remunerações da Câmara Municipal (entidade 1)",
                               "obs": "Remuneração bruta do mês; pode incluir 13º, férias e outros valores eventuais.",
                               "serie": [serie[k] for k in sorted(serie)], "retrato": retrato}, ensure_ascii=False, indent=1), encoding="utf-8")
    print("câmara pessoal:", len(serie), "meses; retrato", retrato and retrato["competencia"])


if __name__ == "__main__":
    main()
