"""Publicações do site da Prefeitura (cruzeiro.sp.gov.br) sobre as entidades que recebem emendas:
convocações para plano de trabalho, chamamentos, termos de fomento e colaboração, aditivos, portarias.

Saída: dados/emendas-docs.json, por CNPJ da entidade, com data, título, link e PDFs de cada publicação.
"""
import html
from concurrent.futures import ThreadPoolExecutor
import json
import re
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
API = "https://www.cruzeiro.sp.gov.br/wp-json/wp/v2/posts"
FORA = re.compile(r"MUNICIPIO DE CRUZEIRO|FUNDO MUNICIPAL")
# termo de busca quando o nome completo não funciona no site
TERMO = {
    "03.739.004/0001-84": "Braços Abertos",
    "04.599.274/0001-08": "Ágape",
    "45.198.504/0001-04": "APAE",
    "47.431.697/0001-19": ["Santa Casa termo", "Santa Casa convênio", "Santa Casa aditivo", "Santa Casa fomento", "Santa Casa colaboração"],
    "01.213.963/0001-36": "Fundação Carlos",
    "47.437.371/0001-07": "Educandário",
    "20.115.915/0001-50": "Tecendo Vidas",
    "48.276.828/0001-01": "Benevides",
    "24.410.707/0001-34": "Efraim",
    "28.544.216/0003-07": "Irmã Lourdes",
    "65.058.794/0001-90": "Gumercindo",
    "47.437.751/0001-33": "Asilo São Vicente",
    "26.927.955/0001-82": "ADAMC",
    "17.873.455/0001-14": "Expand",
    "16.913.798/0001-00": "Semente Missionária",
    "21.825.790/0001-14": "Inocentes",
        "45.388.857/0001-69": "Rotary Club de Cruzeiro Mantiqueira",
    "00.980.711/0001-70": "Rotary",
    "26.250.206/0001-63": "Formação Juvenil",
    "35.689.490/0001-60": "Associação RM",
    "10.664.105/0001-07": "Esportiva de Cruzeiro",
    "66.685.600/0001-49": "Castração",
    "28.852.001/0001-83": "Pequeninos",
    "32.247.952/0001-09": "Veios",
    "45.388.634/0001-00": "Indústrias de Cruzeiro",
}
TIPO = re.compile(r"convoca|plano de trabalho|termo de (fomento|colabora)|aditiv|aditam|chamamento|inexigib|dispensa|portaria|presta[cç][aã]o de contas|emenda|parceria|extrato|visita t[eé]cnica|parecer|relat[oó]rio de (monitoramento|avalia)", re.I)
GEN = {"associacao", "associaçao", "instituto", "de", "da", "do", "dos", "das", "e", "cruzeiro", "centro", "grupo", "club", "clube"}


def sem(t):
    return "".join(c for c in unicodedata.normalize("NFD", t or "") if unicodedata.category(c) != "Mn").lower()


def termo_auto(nome):
    nome = re.sub(r"\s+-\s+[A-Z']+$", "", nome)  # sigla no fim
    nome = re.sub(r"^(ASSOCIA[CÇ][AÃ]O|INSTITUTO|CENTRO|GRUPO|FUNDA[CÇ][AÃ]O)( DE| DA| DO| DOS)?\s+", "", nome, flags=re.I)
    nome = re.sub(r"\s+DE CRUZEIRO$", "", nome, flags=re.I)
    return nome.title().replace(" De ", " de ").replace(" Da ", " da ").replace(" Do ", " do ").replace(" Dos ", " dos ").replace(" A ", " a ").replace(" O ", " o ")


def pdfs_da_pagina(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "ObservatorioCidadaoCruzeiro/1.0"})
        with urllib.request.urlopen(req, timeout=25) as r:
            h = r.read().decode("utf-8", "replace")
    except Exception:
        return None
    out = []
    for u in re.findall(r'href="(https://www\.cruzeiro\.sp\.gov\.br/wp-content/uploads/[^"]+\.(?:pdf|PDF|docx?|xlsx?))"', h):
        if u not in out:
            out.append(u)
    return [{"nome": urllib.parse.unquote(u.rsplit("/", 1)[-1]).rsplit(".", 1)[0].replace("-", " "), "url": u} for u in out[:10]]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "ObservatorioCidadaoCruzeiro/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def buscar(termo):
    out = []
    for pag in range(1, 4):
        q = urllib.parse.urlencode({"search": termo, "per_page": 100, "page": pag, "_fields": "id,date,link,title,content"})
        try:
            r = get(API + "?" + q)
        except Exception:
            break
        out += r
        if len(r) < 100:
            break
    return out


def entidades_emendas():
    E = json.loads((RAIZ / "dados/emendas-portal.json").read_text(encoding="utf-8"))["emendas"]
    ents = {}
    for e in E:
        b = e.get("beneficiario") or ""
        m = re.search(r"(.*?)\s*-\s*(\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2})$", b)
        if not m or FORA.search(b) or re.search(r"\d{11}", m.group(1)):
            continue
        ents[m.group(2)] = m.group(1)
    return ents


def main(ents=None):
    ents = ents or entidades_emendas()
    ant = {}
    arq = RAIZ / "dados/emendas-docs.json"
    if arq.exists():
        for v in json.loads(arq.read_text(encoding="utf-8"))["entidades"].values():
            for d in v["docs"]:
                if d.get("pdfs") is not None:
                    ant[d["url"]] = d["pdfs"]
    saida = {}
    for cnpj, nome in sorted(ents.items()):
        termo = TERMO.get(cnpj) or termo_auto(nome)
        termos = termo if isinstance(termo, list) else [termo]
        chave = sem(re.sub(r" (termo|convênio|aditivo|fomento|colaboração)$", "", termos[0]))
        docs, vistos = [], set()
        achados = []
        for t in termos:
            for p in buscar(t):
                if p["id"] not in vistos:
                    vistos.add(p["id"])
                    achados.append(p)
        for p in achados:
            tit = html.unescape(re.sub("<[^>]+>", "", p["title"]["rendered"])).strip()
            corpo = p.get("content", {}).get("rendered", "")
            if chave not in sem(tit) and chave not in sem(html.unescape(re.sub("<[^>]+>", " ", corpo))[:3000]):
                continue
            if not TIPO.search(tit):
                continue
            pdfs = ant.get(p["link"])
            docs.append({"data": p["date"][:10], "titulo": tit, "url": p["link"], "pdfs": pdfs})
        falta = [d for d in docs if d["pdfs"] is None]
        with ThreadPoolExecutor(8) as ex:
            for d, r in zip(falta, ex.map(lambda d: pdfs_da_pagina(d["url"]), falta)):
                d["pdfs"] = r
        docs.sort(key=lambda d: d["data"])
        saida[cnpj] = {"nome": nome, "termo": termos[0], "docs": docs}
        print(f"{nome[:50]:50} {termos[0]:30} {len(docs)}")
    (RAIZ / "dados/emendas-docs.json").write_text(json.dumps({"fonte": "Site da Prefeitura de Cruzeiro (cruzeiro.sp.gov.br)", "entidades": saida}, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
