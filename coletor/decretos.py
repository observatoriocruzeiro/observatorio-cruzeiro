"""Decretos do prefeito de Cruzeiro (módulo de legislação do Geosiap).

O portal cadastra os decretos do Executivo na categoria "Decreto Legislativo"
(categoria=5). Este coletor baixa a lista inteira, guarda o link do PDF de
cada decreto (consultando a página do ato só para os que ainda não temos),
classifica por tema e calcula os números que faltam em cada ano.

Privacidade: nomes de pessoas citados na ementa (hóspede oficial, luto, etc.)
saem como "[nome omitido]". CPF/RG nunca são gravados.

Saída: dados/decretos.json
"""
import html
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

BRT = timezone(timedelta(hours=-3))
BASE = "https://pmcruzeiro.geosiap.net.br/pmcruzeiro/websis/siapegov/legislativo/leis/"
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dados", "decretos.json")
UA = {"User-Agent": "Mozilla/5.0 (ObservatorioCidadaoCruzeiro; consulta publica)"}

TEMAS = [
    ("Orçamento e crédito", r"cr[ée]dito|suplementa|or[çc]ament|remanej|transpos|dota[çc]|abertura de cr|anula[çc][ãa]o de dota"),
    ("Tributos e taxas", r"\biss\b|\biptu|\bitbi|tribut|\btaxa|imposto|d[íi]vida ativa|refis|\bufm\b|\bupf\b|valor venal|planta gen|anistia|parcelamento de d[ée]bit|fiscal"),
    ("Emergência e calamidade", r"emerg[êe]ncia|calamidade|coronav|covid|pandemia|enchente|chuva|estiagem|dengue|epidem"),
    ("Pessoal e servidores", r"servidor|cargo|vencimento|sal[áa]ri|f[ée]rias|ponto facultativo|expediente|jornada|estagi|concurso|gratifica|aposent|\bvale-|aux[íi]lio"),
    ("Conselhos, comissões e fundos", r"conselho|comiss[ãa]o|comit[êe]|fundo municipal|junta|jari|membros|grupo de trabalho"),
    ("Feriados, luto e datas", r"feriado|luto|comemora|\bsemana\b|\bdia d[oae]\b|hóspede|hospede|carnaval|natal"),
    ("Uso de bens públicos", r"permiss[ãa]o de uso|concess[ãa]o de uso|cess[ãa]o|comodato|uso de [áa]rea|im[óo]vel|desafeta|doa[çc][ãa]o|utilidade p[úu]blica|desapropria|requisi[çc]"),
    ("Saúde", r"sa[úu]de|hospital|santa casa|vigil[âa]ncia|\bsus\b|vacina|medicament|\bupa\b|\bsamu\b"),
    ("Educação", r"educa[çc]|escola|ensino|fundeb|merenda|creche|aluno"),
    ("Trânsito e transporte", r"tr[âa]nsito|transporte|estacionamento|zona azul|ve[íi]culo|t[áa]xi|[ôo]nibus|tarifa de"),
    ("Meio ambiente e urbanismo", r"ambient|[áa]rvore|poda|loteamento|uso e ocupa|plano diretor|zoneamento|\bobras?\b|edifica|urban|terreno|limpeza"),
    ("Regulamentação de lei", r"regulament"),
    ("Altera ou revoga decreto", r"\b(?:altera|revoga)\w*\b.{0,60}decreto"),
    ("Contratos e licitações", r"licita|contrat|preg[ãa]o|registro de pre[çc]o|14\.133|8\.666|compras"),
]
TEMAS = [(t, re.compile(p, re.I)) for t, p in TEMAS]

NOME = r"[A-ZÀ-Ý][\wÀ-ÿ'.-]*(?:\s+(?:d[aeo]s?|e|[A-ZÀ-Ý][\wÀ-ÿ'.-]*))*"
MASCARAS = [
    re.compile(r"(\b(?:[oa]\s+)?(?<!Nossa )(?<!NOSSA )(?<!nossa )(?<!Nosso )(?<!NOSSO )(?<!\x22)(?:Sr|Sra|Senhor|Senhora|Professor|Professora|Prof|Profa|Dr|Dra)\.?\s+)" + NOME),
    re.compile(r"(FALECIMENTO\s+D[OA]\s+(?:(?:EX-)?(?:SERVIDOR|SERVIDORA|PREFEITO|PREFEITA|VEREADOR|VEREADORA|SENHOR|SENHORA)\s+)?)[A-ZÀ-Ý][A-ZÀ-Ý'.\s-]+?(?=[.,;]|$)", re.I),
]
DOC = re.compile(r"\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\bRG\b\s*(?:n[ºo°.]*)?\s*[\d.xX-]+")


# Erros de digitação nas ementas do portal. A ementa fica como está no portal;
# a grafia correta vai num campo à parte ("grafia") e aparece como nota na página.
GRAFIA = {
    "GOMTUR": "COMTUR", "Municipat": "Municipal", "Municlpal": "Municipal", "Muncipal": "Municipal",
    "Municiais": "Municipais", "Municípior": "Município", "Muniípio": "Município",
    "ADMINISTRÇÃO": "ADMINISTRAÇÃO", "Alteraçãoo": "Alteração", "Concuro": "Concurso",
    "DECDETO": "DECRETO", "DEZEMBERO": "DEZEMBRO", "Dectara": "Declara", "Dispôe": "Dispõe",
    "Dispöes": "Dispõe", "dispöe": "dispõe", "Comissäo": "Comissão", "Convocaçäo": "Convocação",
    "Repartiçöes": "Repartições", "alteraçäo": "alteração", "ISSON": "ISSQN", "lssQN": "ISSQN",
    "SOBRB": "SOBRE", "aobre": "sobre", "sore": "sobre", "sobe": "sobre", "SUPENSÃO": "SUSPENSÃO",
    "Txas": "Taxas", "Quallquer": "Qualquer", "atualizaçâo": "atualização", "calendárlo": "calendário",
    "feverreiro": "fevereiro", "lgreja": "Igreja", "lndireta": "Indireta", "lnstitui": "Institui",
    "oexercício": "o exercício", "pagamente": "pagamento", "peovidências": "providências",
    "porrogação": "prorrogação", "providênias": "providências", "ptazo": "prazo",
    "querentena": "quarentena", "regulamenteção": "regulamentação", "títutlo": "título",
    "utilzada": "utilizada", "utlizado": "utilizado", "ãmbito": "âmbito", "Insdústria": "Indústria",
}
GRAFIA_RX = re.compile(r"(?<![\wÀ-ÿ])(" + "|".join(map(re.escape, GRAFIA)) + r")(?![\wÀ-ÿ])")


def grafias(ementa):
    vistos = []
    for m in GRAFIA_RX.finditer(ementa or ""):
        par = [m.group(1), GRAFIA[m.group(1)]]
        if par not in vistos:
            vistos.append(par)
    return vistos


def get(url, tent=3):
    err = None
    for _ in range(tent):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read().decode("latin-1", "ignore")
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(3)
    raise err


def limpo(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def mascara(t):
    t = DOC.sub("[documento omitido]", t)
    for rx in MASCARAS:
        t = rx.sub(lambda m: m.group(1).rstrip() + " [nome omitido]", t)
    return re.sub(r"\s+", " ", t).strip()


def tema(e):
    out = [n for n, rx in TEMAS if rx.search(e)]
    if "Orçamento e crédito" in out:  # crédito suplementar cita "fundo", "saúde" etc. nas dotações
        return ["Orçamento e crédito"]
    return out[:2] or ["Outros"]


def ano_de(numero, data):
    if re.fullmatch(r"\d{2}/\d{2}/(19|20)\d{2}", data or ""):
        return int(data[-4:]), None
    m = re.search(r"/((?:19|20)\d{2})$", numero) or re.search(r"/(\d{2})$", numero)
    if m:
        a = m.group(1)
        a = int(a) if len(a) == 4 else 2000 + int(a)
        nota = f"Data cadastrada no portal: \"{data}\"." if data else "Sem data no portal."
        return a, nota
    return None, "Sem data e sem ano no número."


def anexo(numero, data):
    t = get(f"{BASE}formata_lei.php?Fnumero={urllib.request.quote(numero)}&Fpromulgacao={urllib.request.quote(data)}&categoria=5")
    ids = re.findall(r"lei_documento_anexo\.php\?id=(\d+)&(?:amp;)?tipo=(\d+)", t)
    return [{"id": i, "tipo": tp} for i, tp in ids]


def main(limite_anexos=None):
    try:
        antigo = {(d["numero"], d["data"]): d for d in json.load(open(SAIDA, encoding="utf-8"))["decretos"]}
    except Exception:  # noqa: BLE001
        antigo = {}
    t = get(BASE + "resulta_leis.php")
    decs, buscados = [], 0
    for r in re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S):
        td = re.findall(r"<td[^>]*>(.*?)</td>", r, re.S)
        if len(td) < 8 or limpo(td[1]) != "Decreto Legislativo":
            continue
        numero, ementa_orig, data = limpo(td[0]), limpo(td[5]).strip('"').strip(), limpo(td[6])
        if not ementa_orig and not data:
            continue
        ano, nota = ano_de(numero, data)
        m = re.match(r"0*(\d+)", numero)
        d = {"numero": numero, "n": int(m.group(1)) if m else None, "ano": ano, "data": data,
             "ementa": mascara(ementa_orig), "temas": tema(ementa_orig)}
        if nota:
            d["nota"] = nota
        g = grafias(d["ementa"])
        if g:
            d["grafia"] = g
        old = antigo.get((numero, data))
        if old and "anexos" in old:
            d["anexos"] = old["anexos"]
        decs.append(d)
    falta = [d for d in decs if "anexos" not in d]
    if limite_anexos is not None:
        falta = falta[:limite_anexos]

    def busca(d):
        try:
            d["anexos"] = anexo(d["numero"], d["data"])
        except Exception as e:  # noqa: BLE001
            print(f"  anexo {d['numero']}: {e}", file=sys.stderr)
        return d
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=4) as ex:
        for _ in ex.map(busca, falta):
            buscados += 1
    if not decs:
        print("decretos: lista vazia; mantendo arquivo anterior", file=sys.stderr)
        return
    lac = {}
    for a in sorted({d["ano"] for d in decs if d["ano"]}):
        ns = {d["n"] for d in decs if d["ano"] == a and d["n"]}
        mx = max(ns)
        falt = [i for i in range(1, mx + 1) if i not in ns]
        lac[str(a)] = {"cadastrados": len([d for d in decs if d["ano"] == a]), "maior": mx, "faltam": falt}
    decs.sort(key=lambda d: (d["ano"] or 0, d["n"] or 0), reverse=True)
    out = {"atualizado": datetime.now(BRT).strftime("%Y-%m-%d"),
           "fonte": BASE + "resulta_leis.php",
           "pdf": BASE + "lei_documento_anexo.php?id={id}&tipo={tipo}",
           "ficha": BASE + "formata_lei.php?Fnumero={numero}&Fpromulgacao={data}&categoria=5",
           "lacunas": lac, "decretos": decs}
    with open(SAIDA, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"OK decretos: {len(decs)} ({buscados} fichas consultadas)")


if __name__ == "__main__":
    main()
