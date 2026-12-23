"""Painel do Terceiro Setor: entidades sem fins lucrativos que recebem dinheiro da Prefeitura.

Junta, por CNPJ:
- pagamentos da Prefeitura por ano (dados/prefeitura-AAAA.json, vindos do TCE);
- emendas parlamentares (dados/emendas-portal.json);
- publicações do site da Prefeitura (convocações, termos, aditivos...), via emendas_docs;
- situação na Receita Federal (BrasilAPI), guardada em cache e renovada a cada 30 dias.
Saída: dados/terceiro-setor.json
"""
import datetime as dt
import glob
import json
import re
import time
import urllib.request
from pathlib import Path

import emendas_docs

RAIZ = Path(__file__).resolve().parent.parent
CAT = re.compile(r"subven|termo de (fomento|colabora)|conv[eê]nio|contribui[cç][oõ]es$", re.I)
ORG = re.compile(r"ASSOC|INSTITUTO|\bLAR\b|CASA|CENTRO|GRUPO|CLUB|APAE|ASILO|EDUCAND|FUNDA[CÇ]|GREMIO|G\.R\.E|CONVIVIO|IGREJA|PAROQUIA|SOCIEDADE|ESCOLA DE SAMBA|MOTO|ROTARY|IRMANDADE|CONGREGA|MISS[AÃ]O|OBRA|PASTORAL|COMUNIDADE|ACPAC|ADAMC", re.I)
PUB = re.compile(r"CONS[OÓ]RCIO|MUNIC[IÍ]PIO|FUNDO|C[AÂ]MARA|ESTADO|UNI[AÃ]O|PREVID|CODIVAP|TRIBUNAL|SECRETARIA|GOVERNO|CONSELHO|COMPANHIA|SABESP|BANCO|CAIXA|ASSOCIA[CÇ][AÃ]O DOS FUNCION", re.I)
TERMO = re.compile(r"termo de (fomento|colabora)|conv[eê]nio|aditiv|aditam|convoca|chamamento|inexigib|dispensa", re.I)


def raiz(c):
    return c[:10]


def receita(cnpjs):
    arq = RAIZ / "dados/terceiro-setor-receita.json"
    cache = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
    hoje = dt.date.today()
    for c in cnpjs:
        x = cache.get(c)
        if x and (hoje - dt.date.fromisoformat(x["consultado"])).days < 30:
            continue
        try:
            req = urllib.request.Request("https://brasilapi.com.br/api/cnpj/v1/" + re.sub(r"\D", "", c), headers={"User-Agent": "ObservatorioCidadaoCruzeiro/1.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                d = json.loads(r.read().decode("utf-8"))
            cache[c] = {"consultado": hoje.isoformat(), "situacao": d.get("descricao_situacao_cadastral"), "data_situacao": d.get("data_situacao_cadastral"),
                        "abertura": d.get("data_inicio_atividade"), "natureza": d.get("natureza_juridica"), "atividade": d.get("cnae_fiscal_descricao"),
                        "municipio": d.get("municipio"), "uf": d.get("uf")}
            time.sleep(0.5)
        except Exception:
            continue
    arq.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    return cache


def main():
    pag, nomes, cats = {}, {}, {}
    for f in sorted(glob.glob(str(RAIZ / "dados/prefeitura-20*.json"))):
        ano = int(re.search(r"(\d{4})\.json$", f).group(1))
        for x in json.loads(Path(f).read_text(encoding="utf-8"))["gastos"]["fornecedores"]:
            c = x.get("cnpj")
            if not c:
                continue
            pg = x.get("pago") or 0
            sem_pg = not pg and not (x.get("liquidado") or 0)  # anos antigos: o TCE só traz o empenhado
            pag.setdefault(c, {})[ano] = {"empenhado": round(x.get("empenhado") or 0, 2), "pago": round(pg, 2), "valor": round(x.get("empenhado") if sem_pg else pg, 2), "so_empenho": sem_pg, "como": x.get("principal")}
            nomes[c] = x["nome"]
            if CAT.search(x.get("principal") or ""):
                cats[c] = 1
    ents = {}
    for c in cats:
        n = nomes[c]
        if ORG.search(n) and not PUB.search(n) and not re.search(r"\d{11}", n):
            ents[c] = n
    for c, n in emendas_docs.entidades_emendas().items():
        if ORG.search(n) and not PUB.search(n):
            ents.setdefault(c, n)
    # publicações (usa a mesma coleta da página de emendas)
    emendas_docs.main(ents)
    docs = json.loads((RAIZ / "dados/emendas-docs.json").read_text(encoding="utf-8"))["entidades"]
    emd = json.loads((RAIZ / "dados/emendas-portal.json").read_text(encoding="utf-8"))["emendas"]
    rec = receita(sorted(ents))
    # agrupa matriz e filiais pela raiz do CNPJ
    grupos = {}
    for c in sorted(ents):
        grupos.setdefault(raiz(c), []).append(c)
    ano_atual = dt.date.today().year
    saida = []
    for r, cs in grupos.items():
        principal = sorted(cs, key=lambda c: (c[11:15] != "0001", c))[0]
        anos = {}
        for c in cs:
            for a, v in pag.get(c, {}).items():
                t = anos.setdefault(a, {"empenhado": 0, "pago": 0, "valor": 0, "so_empenho": v["so_empenho"], "como": v["como"]})
                t["empenhado"] = round(t["empenhado"] + v["empenhado"], 2)
                t["pago"] = round(t["pago"] + v["pago"], 2)
                t["valor"] = round(t["valor"] + v["valor"], 2)
        em = []
        for e in emd:
            b = e.get("beneficiario") or ""
            if any(c in b for c in cs):
                em.append({k: e.get(k) for k in ("numero", "ano", "exercicio", "autor", "esfera", "indicado", "empenhado", "pago", "objeto", "situacao")})
        ds = []
        for c in cs:
            ds += (docs.get(c) or {}).get("docs", [])
        vist = set()
        ds = [d for d in sorted(ds, key=lambda d: d["data"]) if not (d["url"] in vist or vist.add(d["url"]))]
        rc = rec.get(principal) or {}
        # sinais (só fatos)
        sinais = []
        for a in sorted(anos):
            if a >= 2023 and anos[a]["valor"] > 0.5 and raiz(principal) != "47.431.697" and not any(TERMO.search(d["titulo"]) and int(d["data"][:4]) in (a - 1, a) for d in ds):
                sinais.append({"tipo": "sem_termo", "ano": a, "texto": f"Recebeu em {a}, mas não achamos termo, convocação ou chamamento publicado no site da Prefeitura em {a - 1} ou {a}."})
        rec_anos = [a for a in anos if anos[a]["valor"] > 0.5]
        if rc.get("situacao") and rc["situacao"].upper() != "ATIVA" and any(a >= ano_atual - 1 for a in rec_anos):
            sinais.append({"tipo": "receita", "texto": f"Situação na Receita Federal: {rc['situacao']}" + (f" desde {rc['data_situacao']}" if rc.get("data_situacao") else "") + ", com pagamento recente da Prefeitura."})
        if rc.get("abertura") and rec_anos and min(rec_anos) - int(rc["abertura"][:4]) <= 1 and min(rec_anos) >= 2010:
            sinais.append({"tipo": "nova", "texto": f"Aberta em {rc['abertura'][:4]} e já recebeu da Prefeitura em {min(rec_anos)}."})
        saida.append({"cnpj": principal, "filiais": [c for c in cs if c != principal], "nome": ents[principal],
                      "pagamentos": {str(a): anos[a] for a in sorted(anos)}, "total": round(sum(v["valor"] for v in anos.values()), 2),
                      "emendas": em, "docs": ds, "receita": rc, "sinais": sinais})
    saida.sort(key=lambda x: -x["total"])
    (RAIZ / "dados/terceiro-setor.json").write_text(json.dumps({"atualizado": dt.datetime.now().isoformat(timespec="minutes"),
        "fonte": "Pagamentos: TCE-SP (Prefeitura). Emendas: Portal da Transparência. Publicações: site da Prefeitura. Situação cadastral: Receita Federal (via BrasilAPI).",
        "entidades": saida}, ensure_ascii=False, indent=1), encoding="utf-8")
    print("terceiro setor:", len(saida), "entidades")


if __name__ == "__main__":
    main()
