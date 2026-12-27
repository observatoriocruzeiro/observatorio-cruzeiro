"""Ações na Justiça (TJSP, e-SAJ, 1º grau, Foro de Cruzeiro).

Busca, pelo nome da parte, os processos em que a Prefeitura, a Câmara ou o
SAAE de Cruzeiro aparecem, e guarda só três classes: ação civil pública,
improbidade administrativa e ação popular. Mandado de segurança fica de fora.

Privacidade: só órgãos públicos aparecem pelo nome. Qualquer outra parte
(pessoa física, empresa, advogado) vira "pessoa física/outra parte". Nada de
nome de paciente, criança ou réu particular vai para o JSON.

Roda uma vez por semana (segunda-feira) ou com ESAJ=1.
Saída: dados/acoes-judiciais.json (acumula; guarda a data em que cada
processo foi visto pela primeira vez).
"""
import html
import http.cookiejar
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

BRT = timezone(timedelta(hours=-3))
B = "https://esaj.tjsp.jus.br"
FORO = "156"
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dados", "acoes-judiciais.json")

# (nome pesquisado, nome completo?) — o e-SAJ grafa os órgãos de vários jeitos.
BUSCAS = [
    ("PREFEITURA MUNICIPAL DE CRUZEIRO", "true"),
    ("MUNICIPIO DE CRUZEIRO", "true"),
    ("FAZENDA PUBLICA DO MUNICIPIO DE CRUZEIRO", ""),
    ("PREFEITO MUNICIPAL DE CRUZEIRO", ""),
    ("PREFEITURA DO MUNICIPIO DE CRUZEIRO", ""),
    ("CAMARA MUNICIPAL DE CRUZEIRO", "true"),
    ("SERVICO AUTONOMO DE AGUA E ESGOTO DE CRUZEIRO", ""),
    ("SAAE DE CRUZEIRO", ""),
]
CLASSES = re.compile(r"Civil P[úu]blica|Improbidade|A[çc][ãa]o Popular", re.I)
FORA = re.compile(r"Mandado de Seguran", re.I)
PUBLICOS = [
    (re.compile(r"C[âa]mara Municipal", re.I), "Câmara Municipal de Cruzeiro"),
    (re.compile(r"[ÁA]gua e Esgoto|\bS\.?\s?A\.?\s?A\.?\s?E\b", re.I), "SAAE de Cruzeiro"),
    (re.compile(r"Prefeit|Munic[íi]pio de Cruzeiro|Municipalidade|Fazenda P[úu]blica do Munic", re.I), "Prefeitura de Cruzeiro"),
    (re.compile(r"Minist[ée]rio P[úu]blico", re.I), "Ministério Público de SP"),
    (re.compile(r"Defensoria", re.I), "Defensoria Pública"),
    (re.compile(r"Fazenda P[úu]blica do Estado|Estado de S[ãa]o Paulo", re.I), "Estado de São Paulo"),
    (re.compile(r"\bUni[ãa]o\b", re.I), "União"),
]
ORGAO = {"Prefeitura de Cruzeiro": "prefeitura", "Câmara Municipal de Cruzeiro": "camara", "SAAE de Cruzeiro": "saae"}

cj = http.cookiejar.CookieJar()
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
op.addheaders = [("User-Agent", "Mozilla/5.0 (ObservatorioCidadaoCruzeiro; consulta publica semanal)")]


def get(u):
    err = None
    for _ in range(3):
        try:
            return op.open(u, timeout=60).read().decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            err = e
            if "400" in str(e):
                break
            time.sleep(3)
    raise err


def limpo(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def itens(t):
    out = []
    for li in re.findall(r'<div class="row unj-ai-c home__lista-de-processos">(.*?)</li>', t, re.S):
        def g(p):
            m = re.search(p, li, re.S)
            return limpo(m.group(1)) if m else ""
        cod = re.search(r"processo\.codigo=([^&\"]+)", li)
        out.append({"num": g(r'class="linkProcesso"[^>]*>(.*?)</a>'), "cod": cod.group(1) if cod else "",
                    "classe": g(r'class="classeProcesso">(.*?)</div>'),
                    "assunto": g(r'class="assuntoPrincipalProcesso">(.*?)</div>'),
                    "data": g(r'class="dataLocalDistribuicaoProcesso">(.*?)</div>')})
    return out


def busca(nome, completo):
    u = B + "/cpopg/search.do?" + urllib.parse.urlencode({
        "conversationId": "", "cbPesquisa": "NMPARTE", "dadosConsulta.valorConsulta": nome,
        "cdForo": FORO, "chNmCompleto": completo})
    t = get(u)
    res, pg = [], 1
    while True:
        it = itens(t)
        res += it
        nx = re.search(r'href="(/cpopg/trocarPagina\.do\?paginaConsulta=' + str(pg + 1) + r'[^"]*)"', t)
        if not it or not nx or pg >= 400:
            break
        pg += 1
        time.sleep(0.4)
        try:
            t = get(B + html.unescape(nx.group(1)))
        except Exception as e:  # noqa: BLE001  (o e-SAJ às vezes recusa páginas profundas)
            print(f"  e-SAJ parou na página {pg} de '{nome}': {e}", file=sys.stderr)
            break
    return res


def publico(nome):
    for rx, rot in PUBLICOS:
        if rx.search(nome):
            return rot
    return None


def detalhe(cod):
    t = get(f"{B}/cpopg/show.do?processo.codigo={cod}&processo.foro={FORO}")

    def campo(i):
        m = re.search(r'id="' + i + r'"[^>]*>(.*?)</', t, re.S)
        return limpo(m.group(1)) if m else ""
    partes = []
    m = re.search(r'id="tableTodasPartes"(.*?)</table>', t, re.S) or re.search(r'id="tablePartesPrincipais"(.*?)</table>', t, re.S)
    if m:
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", m.group(1), re.S):
            tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
            if len(tds) < 2:
                continue
            polo = limpo(tds[0]).rstrip(":")
            if re.search(r"Advogad|Perit|Procurad|Assist|Curador|Represent", polo, re.I):
                continue
            nome = limpo(re.split(r"<br|Advogad", tds[1])[0])
            partes.append({"polo": polo, "nome": publico(nome) or "pessoa física/outra parte"})
    tags = [limpo(x) for x in re.findall(r'<span[^>]*class="[^"]*unj-tag[^"]*"[^>]*>(.*?)</span>', t, re.S)]
    return {"vara": campo("varaProcesso"), "valor": campo("valorAcaoProcesso"),
            "situacao": [x for x in tags if x and "prioritária" not in x.lower()],
            "partes": partes}


def main():
    try:
        antigo = json.load(open(SAIDA, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        antigo = {"processos": []}
    vistos = {p["numero"]: p for p in antigo.get("processos", [])}
    hoje = datetime.now(BRT).strftime("%Y-%m-%d")
    achados = {}
    for nome, comp in BUSCAS:
        try:
            r = busca(nome, comp)
        except Exception as e:  # noqa: BLE001
            print(f"ERRO e-SAJ '{nome}': {e}", file=sys.stderr)
            continue
        print(f"e-SAJ '{nome}': {len(r)} processos")
        for x in r:
            if CLASSES.search(x["classe"]) and not FORA.search(x["classe"]) and x["num"]:
                achados.setdefault(x["num"], dict(x, buscas=set()))["buscas"].add(nome)
    if not achados:
        print("e-SAJ: nada encontrado; mantendo o arquivo anterior", file=sys.stderr)
        return
    procs = []
    for num, x in achados.items():
        p = {"numero": num, "classe": x["classe"], "assunto": x["assunto"],
             "distribuicao": x["data"].split(" - ")[0].strip(),
             "link": f"{B}/cpopg/show.do?processo.codigo={x['cod']}&processo.foro={FORO}",
             "visto_em": vistos.get(num, {}).get("visto_em", hoje)}
        try:
            p.update(detalhe(x["cod"]))
            time.sleep(0.4)
        except Exception as e:  # noqa: BLE001
            print(f"  detalhe {num}: {e}", file=sys.stderr)
            old = vistos.get(num, {})
            for k in ("vara", "valor", "situacao", "partes"):
                if k in old:
                    p[k] = old[k]
        if not p.get("vara") and " - " in x["data"]:
            p["vara"] = x["data"].split(" - ", 1)[1].strip()
        orgs = {ORGAO[q["nome"]] for q in p.get("partes", []) if q["nome"] in ORGAO}
        orgs |= {ORGAO[publico(b)] for b in x["buscas"] if publico(b) in ORGAO}
        orgs = sorted(orgs)
        p["orgaos"] = orgs or ["prefeitura"]
        procs.append(p)
    # processos que sumiram da busca continuam no arquivo (marcados), para não perder histórico
    for num, old in vistos.items():
        if num not in achados:
            old["fora_da_busca"] = True
            procs.append(old)
    procs.sort(key=lambda p: p["distribuicao"][6:] + p["distribuicao"][3:5] + p["distribuicao"][:2], reverse=True)
    out = {"atualizado": hoje,
           "fonte": "TJSP — e-SAJ, consulta processual pública de 1º grau, Foro de Cruzeiro",
           "criterio": "Processos em que Prefeitura/Município, Câmara ou SAAE de Cruzeiro são parte; "
                       "classes: ação civil pública, improbidade administrativa, ação popular.",
           "processos": procs}
    with open(SAIDA, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    print(f"OK {SAIDA}: {len(procs)} ações")


if __name__ == "__main__":
    main()
