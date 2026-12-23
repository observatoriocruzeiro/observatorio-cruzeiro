"""Emendas parlamentares federais destinadas a Cruzeiro-SP.

Roda no GitHub Actions (os sites do governo federal não abrem no ambiente local).
Fontes:
  1. Portal da Transparência (CGU) — arquivo "Emendas parlamentares" (autor, ano, função, valores).
  2. Tesouro Transparente — "Emendas Parlamentares Individuais e de Bancada para estados, municípios e DF"
     (ordens bancárias pagas ao município, com mês e ano).
  3. Transferegov — transferências especiais ("emendas Pix"): plano de ação e situação.
Grava dados/emendas-federais-bruto.json (linhas filtradas, para conferência) e dados/emendas-federais.json.
"""
import csv
import io
import json
import os
import re
import sys
import unicodedata
import urllib.request
import zipfile
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(RAIZ, "dados")
UA = {"User-Agent": "Mozilla/5.0 (Observatorio Cidadao de Cruzeiro; observatoriocruzeiro@gmail.com)"}
CNPJ_PREF = "46668596000101"
IBGE = "3513405"

URL_CGU = "https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares/UNICO"
CKAN_TESOURO = ("https://www.tesourotransparente.gov.br/ckan/api/3/action/package_show"
                "?id=83e419da-1552-46bf-bfc3-05160b2c46c9")
API_ESPECIAIS = "https://api.transferegov.gestao.gov.br/transferenciasespeciais"


def baixar(url, timeout=300):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def norm(t):
    t = unicodedata.normalize("NFD", str(t or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()


def num(v):
    v = str(v or "").strip().replace(".", "").replace(",", ".")
    try:
        return float(v)
    except ValueError:
        return 0.0


def eh_cruzeiro(linha):
    """Linha cujo município/localidade é Cruzeiro-SP ou cujo favorecido é a Prefeitura."""
    txt = " | ".join(str(v) for v in linha.values())
    if CNPJ_PREF in re.sub(r"\D", "", txt):
        return True
    for k, v in linha.items():
        nk = norm(k)
        if any(p in nk for p in ("municipio", "localidade", "nome do ente", "ente")):
            nv = norm(v)
            if nv in ("cruzeiro", "cruzeiro sp", "cruzeiro sao paulo") or nv.startswith("cruzeiro sp"):
                return True
            if re.fullmatch(r"cruzeiro\W*\(?sp\)?", str(v).strip().lower()):
                return True
    cod = [v for k, v in linha.items() if "ibge" in norm(k)]
    return any(str(c).strip().startswith(IBGE[:6]) and str(c).strip() in (IBGE, IBGE[:6]) for c in cod)


def ler_csv(b):
    for enc in ("utf-8-sig", "latin-1"):
        try:
            txt = b.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    sep = ";" if txt[:2000].count(";") > txt[:2000].count(",") else ","
    return list(csv.DictReader(io.StringIO(txt), delimiter=sep))


def cgu(bruto):
    z = zipfile.ZipFile(io.BytesIO(baixar(URL_CGU, 600)))
    for n in z.namelist():
        if not n.lower().endswith(".csv"):
            continue
        linhas = ler_csv(z.read(n))
        sel = [l for l in linhas if eh_cruzeiro(l)]
        bruto["cgu"][n] = {"colunas": list(linhas[0].keys()) if linhas else [], "total": len(linhas), "linhas": sel}
        print(f"CGU {n}: {len(linhas)} linhas, {len(sel)} de Cruzeiro")


def tesouro(bruto):
    pkg = json.loads(baixar(CKAN_TESOURO))
    for r in pkg["result"]["resources"]:
        fmt = (r.get("format") or "").lower()
        url = r.get("url") or ""
        if fmt not in ("csv", "zip") and not url.lower().endswith((".csv", ".zip")):
            continue
        b = baixar(url, 600)
        arquivos = []
        if url.lower().endswith(".zip") or b[:2] == b"PK":
            z = zipfile.ZipFile(io.BytesIO(b))
            arquivos = [(n, z.read(n)) for n in z.namelist() if n.lower().endswith(".csv")]
        else:
            arquivos = [(r.get("name") or url, b)]
        for n, conteudo in arquivos:
            linhas = ler_csv(conteudo)
            sel = [l for l in linhas if eh_cruzeiro(l)]
            bruto["tesouro"][n] = {"colunas": list(linhas[0].keys()) if linhas else [], "total": len(linhas), "linhas": sel}
            print(f"Tesouro {n}: {len(linhas)} linhas, {len(sel)} de Cruzeiro")


def especiais(bruto):
    tentativas = [
        ("plano_acao_especial", "cnpj_beneficiario_plano_acao=eq." + CNPJ_PREF),
        ("plano_acao_especial", "codigo_ibge_beneficiario_plano_acao=eq." + IBGE),
    ]
    for tabela, filtro in tentativas:
        try:
            dados = json.loads(baixar(f"{API_ESPECIAIS}/{tabela}?{filtro}&limit=1000"))
            if dados:
                bruto["especiais"][tabela] = dados
                print(f"Especiais {tabela} ({filtro}): {len(dados)}")
                break
        except Exception as e:  # noqa: BLE001
            print(f"Especiais {tabela} ({filtro}) falhou: {e}", file=sys.stderr)
    planos = bruto["especiais"].get("plano_acao_especial") or []
    ids = [p.get("id_plano_acao") for p in planos if p.get("id_plano_acao")]
    for tabela in ("empenho_especial", "ordem_pagamento_ordem_bancaria_especial", "relatorio_gestao_especial",
                   "executor_especial", "meta_especial"):
        out = []
        for i in range(0, len(ids), 50):
            lote = ",".join(str(x) for x in ids[i:i + 50])
            try:
                out += json.loads(baixar(f"{API_ESPECIAIS}/{tabela}?id_plano_acao=in.({lote})&limit=5000"))
            except Exception as e:  # noqa: BLE001
                print(f"Especiais {tabela} falhou: {e}", file=sys.stderr)
                break
        bruto["especiais"][tabela] = out
        print(f"Especiais {tabela}: {len(out)}")


def main():
    bruto = {"coletado_em": date.today().isoformat(), "cgu": {}, "tesouro": {}, "especiais": {}}
    for nome, f in (("CGU", cgu), ("Tesouro", tesouro), ("Transferegov", especiais)):
        try:
            f(bruto)
        except Exception as e:  # noqa: BLE001
            print(f"ERRO emendas {nome}: {e}", file=sys.stderr)
    if any(bruto[k] for k in ("cgu", "tesouro", "especiais")):
        json.dump(bruto, open(os.path.join(D, "emendas-federais-bruto.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
    return bruto


if __name__ == "__main__":
    main()
