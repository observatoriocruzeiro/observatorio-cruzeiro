"""Lista de lugares de Cruzeiro usada pelo mapa "O que tem na sua rua?".

Fontes (todas públicas e gratuitas):
- ruas, bairros e coordenadas: IBGE, Cadastro Nacional de Endereços (CNEFE, Censo 2022);
- acentos dos nomes das ruas, praças: OpenStreetMap (Overpass);
- escolas públicas: INEP, Censo Escolar (endereço) — a coordenada sai do endereço;
- unidades de saúde do SUS: CNES/DataSUS (endereço e coordenada).

Do CNEFE só se guarda o ponto médio de trechos de rua: nada sobre quem mora em cada endereço.
Do CNES nunca se guarda nome nem CPF de responsável.
Grava dados/mapa-lugares.json.

Uso: python3 coletor/mapa_lugares.py [tudo]
Sem argumento, só atualiza o que estiver vencido (saúde: 7 dias; escolas e OSM: 30 dias).
"""
import csv
import io
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(RAIZ, "dados", "mapa-lugares.json")
BRT = timezone(timedelta(hours=-3))
UA = {"User-Agent": "Mozilla/5.0 (compatible; ObservatorioCidadaoCruzeiro/1.0; +https://observatoriocruzeiro.github.io)"}
IBGE = "3513405"
CNEFE = ("https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/"
         "Arquivos_CNEFE/CSV/Municipio/35_SP/3513405_CRUZEIRO.zip")
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
INEP = "https://download.inep.gov.br/dados_abertos/microdados_censo_escolar_{}.zip"
CNES = "https://cnes.datasus.gov.br/services/estabelecimentos"
# Moldura do município: coordenada fora daqui é erro de cadastro.
CAIXA = (-22.68, -22.44, -45.13, -44.88)

ABREV = {"R": "RUA", "AV": "AVENIDA", "AVN": "AVENIDA", "TRAV": "TRAVESSA", "PCA": "PRACA", "PC": "PRACA",
         "AL": "ALAMEDA", "EST": "ESTRADA", "ROD": "RODOVIA", "DR": "DOUTOR", "DRA": "DOUTORA", "DRO": "DOUTOR", "PROF": "PROFESSOR",
         "PROFA": "PROFESSORA", "CEL": "CORONEL", "CAP": "CAPITAO", "ENG": "ENGENHEIRO", "EXP": "EXPEDICIONARIO",
         "VER": "VEREADOR", "DEP": "DEPUTADO", "MONS": "MONSENHOR", "MAJ": "MAJOR", "SGT": "SARGENTO", "SARG": "SARGENTO",
         "TEN": "TENENTE", "PE": "PADRE", "PREF": "PREFEITO", "GOV": "GOVERNADOR", "PRES": "PRESIDENTE", "STA": "SANTA",
         "STO": "SANTO", "S": "SAO", "JD": "JARDIM", "JARIM": "JARDIM", "VL": "VILA", "COM": "COMENDADOR"}
TITULOS = {"DOUTOR", "DOUTORA", "PROFESSOR", "PROFESSORA", "CORONEL", "CAPITAO", "ENGENHEIRO", "EXPEDICIONARIO", "VEREADOR", "DEPUTADO",
           "MONSENHOR", "MAJOR", "SARGENTO", "TENENTE", "PADRE", "PREFEITO", "GOVERNADOR", "PRESIDENTE", "COMENDADOR", "DONA", "PASTOR",
           "IRMA", "COMISSARIO", "REVERENDO"}
LIGA = {"DE", "DA", "DO", "DOS", "DAS", "E"}

# Bairros: nome no site -> grafias usadas pelo IBGE e pela Prefeitura (sem acento).
BAIRROS = {
    "Centro": ["CENTRO"], "Itagaçaba": ["ITAGACABA"], "Jardim América": ["JARDIM AMERICA"], "Vila Romana": ["VILA ROMANA", "VILA ROMANA 2"],
    "Retiro da Mantiqueira": ["RETIRO DA MANTIQUEIRA"], "II Retiro da Mantiqueira": ["SEGUNDO RETIRO DA MANTIQUEIRA", "SEGUNDO RETIRO", "II RETIRO DA MANTIQUEIRA", "II RETIRO"],
    "Lagoa Dourada I": ["LAGOA DOURADA 1", "LAGOA DOURADA I", "LAGOA DOURADA", "LAGOA DOURA 1"], "Lagoa Dourada II": ["LAGOA DOURADA 2", "LAGOA DOURADA II"],
    "Jardim Paraíso": ["JARDIM PARAISO"], "Vila Brasil": ["VILA BRASIL", "CECAP", "CECAP VELHA"], "Vila Paulista": ["VILA PAULISTA"],
    "Vila Dr. João Batista (parte alta)": ["VILA BATISTA PARTE ALTA", "VILA DOUTOR JOAO BATISTA PARTE ALTA", "VILA DOUTOR JOAO BATISTA", "VILA JOAO BATISTA", "VILA BATISTA"],
    "Vila Dr. João Batista (parte baixa)": ["VILA BATISTA PARTE BAIXA", "VILA DOUTOR JOAO BATISTA PARTE BAIXA"],
    "Vila Regina Célia": ["VILA REGINA CELIA", "REGINA CELIA"], "Jardim São José": ["JARDIM SAO JOSE", "SAO JOSE"],
    "Vila Ana Rosa": ["VILA ANA ROSA", "ANA ROSA", "VILA ANA ROSA NOVAES"], "Washington Beleza": ["VILA WASHINGTON BELEZA", "WASHINGTON BELEZA"],
    "Vila Celestina": ["VILA CELESTINA", "VILA CELESTINA NOVAES"], "Pontilhão / KM 4": ["VILA PONTILHAO", "PONTILHAO", "KM 04", "KM 4", "KM4"],
    "Jardim Primavera": ["JARDIM PRIMAVERA"], "Parque Primavera": ["PARQUE PRIMAVERA"], "Bela Vista": ["BELA VISTA"],
    "Vila Comerciários": ["BAIRRO DOS COMERCIARIOS", "VILA COMERCIARIOS", "VILA DOS COMERCIARIOS", "COMERCIARIOS"], "Vila Canevari": ["VILA CANEVARI"],
    "Vila Suely": ["VILA SUELY", "VILA SUELI"], "Vila Rita Lucrécia Pinto": ["VILA RITA LUCRECIA PINTO", "VILA LUCRECIA PINTO"],
    "Santa Cecília": ["SANTA CECILIA"], "Vila Novaes": ["VILA NOVAES"], "Vila Paulo Romeu": ["VILA PAULO ROMEU", "VILA PAULO"], "Vila Biondi": ["VILA BIONDE", "VILA BIONDI"],
    "Santa Luzia": ["SANTA LUZIA"], "Colinas da Mantiqueira": ["COLINAS DA MANTIQUEIRA"],
    "Jardim dos Metalúrgicos": ["JARDIM DOS METALURGICOS", "RESIDENCIAL DOS METALURGICOS"], "Várzea Alegre": ["VARZEA ALEGRE", "ESTRADA MUNICIPAL DA VARZEA ALEGRE"],
    "Vila Esmeralda": ["VILA ESMERALDA"], "Vila Expedicionários Cruzeirenses": ["VILA EXPEDICIONARIOS", "VILA EXPEDICIONARIOS CRUZEIRENSES"],
    "São Judas Tadeu": ["SAO JUDAS TADEU", "VILA SAO JUDAS TADEU", "VILA SAO JUDAS"],
    "Virgílio Antunes": ["VIRGILIO ANTUNES", "VILA VIRGILIO ANTUNES DE OLIVEIRA", "VILA VIRGILIO ANTUNES"], "Vila Clara": ["VILA CLARA"], "Vista Alegre": ["VISTA ALEGRE"],
    "Vila Juvenal": ["VILA JUVENAL"], "Entre Rios": ["ENTRE RIOS"], "Parque Arminda": ["PARQUE ARMINDA"], "Embaú Mirim": ["EMBAU MIRIM"],
    "Jardim Imperial": ["JARDIM IMPERIAL"], "Vila Maria": ["VILA MARIA"], "Village Nesralla Rubez": ["VILAGE NESRALLA RUBEZ", "VILLAGE NESRALLA RUBEZ"],
    "Nova Cruzeiro": ["VILA NOVA CRUZEIRO", "NOVA CRUZEIRO"], "Vista Verde": ["CONDOMINIO VISTA VERDE"], "Residencial das Palmeiras": ["RESIDENCIAL DAS PALMEIRAS"],
    "Vila Maria Antonieta": ["VILA MARIA ANTONIETA"], "Vila Loyelo": ["VILA LOYELO", "LOYELO"], "Batedor": ["BATEDOR"], "Jardim Europa": ["JARDIM EUROPA"],
    "Brejetuba": ["BREJETUBA"], "Terras do Haddad": ["TERRAS DO HADDAD"], "Rufino de Almeida": ["ESTRADA RUFINO DE ALMEIDA", "RUFINO DE ALMEIDA"],
    "Morro dos Ingleses": ["MORRO DOS INGLESES"], "Rio Monteiro": ["RIO MONTEIRO"], "Passa Vinte": ["PASSA VINTE"], "Cantagalo": ["CANTAGALO"],
    "Água Limpa": ["AGUA LIMPA"], "Vila Crispim": ["SAO CRISPIM", "VILA SAO CRISPIM", "VILA CRISPIM"],
}
# Correções de grafia de praças no OpenStreetMap.
PRACAS = {"Praça Ântonio Neves Arantes": "Praça Dr. Antero Neves Arantes", "PraçaSanta Cecília": "Praça Santa Cecília",
          "Praça da Biblia": "Praça da Bíblia", "Praça São Cristovão": "Praça São Cristóvão", "Bosque Municipal (Adventree Park)": "Bosque Municipal"}
ALIAS_BAIRRO = {a: n for n, l in BAIRROS.items() for a in l}


def sem_acento(t):
    return unicodedata.normalize("NFD", str(t or "")).encode("ascii", "ignore").decode().upper()


def norm(t):
    """Texto -> palavras sem acento, com abreviações abertas (R. DR. -> RUA DOUTOR)."""
    t = re.sub(r"[ºª°]", " ", str(t or ""))
    t = re.sub(r"[^A-Z0-9]+", " ", sem_acento(t)).strip()
    return " ".join(ABREV.get(p, p) for p in t.split())


def nucleo(palavras):
    """Nome da rua sem títulos nem preposições: DOUTOR JOSE DE CASTRO -> JOSE CASTRO."""
    n = [p for p in palavras if p not in TITULOS and p not in LIGA]
    return " ".join(n) or " ".join(palavras)


def abrir(url, timeout=180, tentativas=3, **kw):
    for i in range(tentativas):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **kw.get("h", {})}, data=kw.get("data")), timeout=timeout) as r:
                return r.read()
        except Exception:  # noqa: BLE001
            if i == tentativas - 1:
                raise
            time.sleep(4 * (i + 1))


def dentro(lat, lon):
    return CAIXA[0] < lat < CAIXA[1] and CAIXA[2] < lon < CAIXA[3]


def mediana(v):
    v = sorted(v)
    return v[len(v) // 2]


def centro(pontos):
    """Ponto real mais perto do meio (para o marcador cair na rua, não no quarteirão)."""
    la, lo = mediana([p[0] for p in pontos]), mediana([p[1] for p in pontos])
    return min(pontos, key=lambda p: (p[0] - la) ** 2 + (p[1] - lo) ** 2)


ACENTOS = {a.upper(): b for a, b in (x.split(":") for x in """Joao:João Jose:José Antonio:Antônio Sao:São Goncalves:Gonçalves Magalhaes:Magalhães
Agua:Água Varzea:Várzea Embau:Embaú Independencia:Independência Expedicionario:Expedicionário Capitao:Capitão Saude:Saúde Atencao:Atenção Clinica:Clínica
Basica:Básica Reabilitacao:Reabilitação Regulacao:Regulação Gestao:Gestão Referencia:Referência Policlinica:Policlínica Urgencia:Urgência Movel:Móvel Nivel:Nível
Pre-Hospitalar:Pré-Hospitalar Servico:Serviço Vigilancia:Vigilância Alcool:Álcool Odontologica:Odontológica Odontologico:Odontológico Farmacia:Farmácia
Manipulacao:Manipulação Dispensacao:Dispensação Laboratorio:Laboratório Ambulatorio:Ambulatório Ambulatorial:Ambulatorial Medico:Médico Historico:Histórico Fe:Fé
Cecilia:Cecília America:América Paraiso:Paraíso Itagacaba:Itagaçaba Luiz:Luiz Virgilio:Virgílio Maurilio:Maurílio Gloria:Glória Lucia:Lúcia Mario:Mário
Vinicius:Vinícius Fabio:Fábio Flavio:Flávio Julio:Júlio Claudio:Cláudio Celia:Célia Lidia:Lídia Helio:Hélio Otavio:Otávio Olivia:Olívia Sergio:Sérgio Junior:Júnior
Araujo:Araújo Goes:Góes Simoes:Simões Guimaraes:Guimarães Imunobiologico:Imunobiológico Domiciliar:Domiciliar Terapeutico:Terapêutico Rebouças:Rebouças Reboucas:Rebouças
Heloisa:Heloísa Abrao:Abraão Payao:Payão Hermogenes:Hermógenes Marcinio:Marcínio Tibirica:Tibiriçá Estacao:Estação Fazenda:Fazenda Brasilia:Brasília Patrocinio:Patrocínio
Marilia:Marília Ines:Inês Irma:Irmã Tome:Tomé Conceicao:Conceição Assuncao:Assunção Espirito:Espírito Crianca:Criança Teotonio:Teotônio Benedito:Benedito
Cristovao:Cristóvão Sebastiao:Sebastião Damiao:Damião Estevao:Estevão Adolescencia:Adolescência Lucrecia:Lucrécia Suely:Suely Monica:Mônica Cassia:Cássia""".split() if ":" in x)}


def bonito(t):
    p = t.title().split()
    return " ".join(x.lower() if i and x.upper() in LIGA else ACENTOS.get(x.upper(), x) for i, x in enumerate(p))


def nome_escola(n, rede):
    """INEP grava "ANTUNES VIRGILIO PROF" e "DOM BOSCO CRECHE MUNICIPAL": põe na ordem de leitura."""
    if n.startswith("CEL JTO"):
        return "Centro de Estudo de Línguas (junto à EE Oswaldo Cruz)"
    n = n.replace("SANT ANA", "SANTANA").replace(" CENTRO DE ATENCAO INTEGRAL A CRIANCA", " (CAIC)")
    m = re.match(r"(.+) (CRECHE MUNICIPAL)$", n)
    if m:
        n = f"{m.group(2)} {m.group(1)}"
    m = re.match(r"(.+) (PROFA?|DR|MAJOR|PADRE|CAPITAO)$", n)
    if m:
        n = f"{ABREV.get(m.group(2), m.group(2))} {m.group(1)}"
    if rede == "Estadual" and not n.startswith("ETEC"):
        n = "ESCOLA ESTADUAL " + n
    return bonito(n).replace("Etec ", "ETEC ").replace("(Caic)", "(CAIC)")


# ---------------------------------------------------------------- ruas e bairros
def ruas_e_bairros(osm):
    z = zipfile.ZipFile(io.BytesIO(abrir(CNEFE)))
    nome = next(n for n in z.namelist() if n.lower().endswith(".csv"))
    ruas, bairros, ensino = defaultdict(list), defaultdict(list), []
    for r in csv.DictReader(io.TextIOWrapper(z.open(nome), "utf-8"), delimiter=";"):
        try:
            lat, lon = float(r["LATITUDE"]), float(r["LONGITUDE"])
        except ValueError:
            continue
        if r["COD_ESPECIE"] == "4":
            ensino.append([norm(r["DSC_ESTABELECIMENTO"]), round(lat, 5), round(lon, 5)])
        b = ALIAS_BAIRRO.get(norm(r["DSC_LOCALIDADE"]))
        if b:
            bairros[b].append((lat, lon))
        if r["NOM_TIPO_SEGLOGR"] in ("RUA", "AVENIDA", "ESTRADA", "ALAMEDA", "TRAVESSA", "RODOVIA", "VIELA", "PRACA", "VICINAL", "PATIO"):
            chave = (r["NOM_TIPO_SEGLOGR"], norm(" ".join([r["NOM_TITULO_SEGLOGR"], r["NOM_SEGLOGR"]])))
            ruas[chave].append((lat, lon, int(r["NUM_ENDERECO"] or 0), b or ""))
    acento = {}
    for n in osm["ruas"]:
        p = norm(n).split()
        acento[nucleo(p[1:])] = n
    saida = []
    for (tipo, chave), pts in sorted(ruas.items()):
        if len(chave) < 3 or chave in ("SEM DENOMINACAO", "PROJETADA") or re.fullmatch(r"[A-Z]|\d+", chave):
            continue
        nuc = nucleo(chave.split())
        osm_nome = acento.get(nuc)
        # Usa a grafia com acento do OSM só quando é o mesmo tipo de via.
        if osm_nome:
            osm_nome = " ".join(w if w.lower() in ("de", "da", "do", "dos", "das", "e") else w[:1].upper() + w[1:] for w in osm_nome.split())
        certo = osm_nome if osm_nome and norm(osm_nome).split()[0] == tipo else {"PRACA": "Praça", "PATIO": "Pátio"}.get(tipo, tipo.title()) + " " + bonito("X " + chave)[2:]
        lat, lon = centro(pts)[:2]
        trechos = defaultdict(list)
        for p in pts:
            if p[2]:
                trechos[(p[2] // 50, p[3])].append(p)
        saida.append({"nome": certo, "chave": chave, "lat": round(lat, 5), "lon": round(lon, 5),
                      "bairro": Counter(p[3] for p in pts if p[3]).most_common(1)[0][0] if any(p[3] for p in pts) else "",
                      "bairros": sorted({p[3] for p in pts if p[3]}),
                      "trechos": [[mediana([q[2] for q in v]), *(round(x, 5) for x in centro(v)[:2]), k[1]] for k, v in sorted(trechos.items())]})
    # Ruas que só existem no OpenStreetMap
    tem = {nucleo(r["chave"].split()) for r in saida}
    for n, (lat, lon) in osm["ruas"].items():
        p = norm(n).split()
        if len(p) > 1 and nucleo(p[1:]) not in tem and dentro(lat, lon):
            saida.append({"nome": n, "chave": " ".join(p[1:]), "lat": lat, "lon": lon, "bairro": "", "bairros": [], "trechos": []})
    lb = []
    for n, pts in bairros.items():
        lat, lon = centro(pts)
        lb.append({"nome": n, "lat": round(lat, 5), "lon": round(lon, 5), "alias": BAIRROS[n]})
    # Rua sem bairro no cadastro: fica com o bairro mais próximo, até 700 m.
    for r in saida:
        if not r["bairro"]:
            q = min(lb, key=lambda b: (b["lat"] - r["lat"]) ** 2 + (b["lon"] - r["lon"]) ** 2)
            if ((q["lat"] - r["lat"]) ** 2 + (q["lon"] - r["lon"]) ** 2) ** .5 < 0.007:
                r["bairro"] = q["nome"]
    return saida, sorted(lb, key=lambda b: b["nome"]), ensino


def coletar_osm():
    q = """[out:json][timeout:120];rel(5349606);map_to_area->.a;
(way(area.a)[highway][name];nwr(area.a)[leisure=park][name];nwr(area.a)[name~"^(Praça|Museu|Bosque|Centro Cultural)"];);out center tags;"""
    erro = None
    for u in OVERPASS:
        try:
            d = json.loads(abrir(u, tentativas=4, data=urllib.parse.urlencode({"data": q}).encode()))["elements"]
            if len(d) > 300:
                break
        except Exception as e:  # noqa: BLE001
            erro = e
    else:
        raise RuntimeError(f"OpenStreetMap: {erro}")
    ruas, pracas = {}, {}
    for e in d:
        c = e.get("center") or e
        lat, lon, n = c.get("lat"), c.get("lon"), re.sub(r"\s+", " ", e["tags"]["name"]).strip()
        if lat is None or not dentro(lat, lon):
            continue
        if "highway" in e["tags"]:
            ruas.setdefault(n, (round(lat, 5), round(lon, 5)))
        else:
            pracas.setdefault(PRACAS.get(n, n), (round(lat, 5), round(lon, 5)))
    return {"ruas": ruas, "pracas": pracas}


# ---------------------------------------------------------------- endereço -> ponto
class Ponto:
    def __init__(self, ruas):
        self.por = defaultdict(list)
        for r in ruas:
            self.por[nucleo(r["chave"].split())].append(r)

    def achar(self, rua, numero=None, bairro=None, perto=None):
        """Rua do cadastro com esse nome. Há nomes repetidos (rua e rodovia): decide pelo bairro, pelo tipo, pelo número e pela coordenada."""
        p = norm(rua).split()
        tipo = p[0].title() if p else ""
        while p and p[0] in ("RUA", "AVENIDA", "ALAMEDA", "ESTRADA", "RODOVIA", "PRACA", "TRAVESSA"):
            p = p[1:]
        alvo = nucleo(p)
        c = self.por.get(alvo) or self.por.get(" ".join(alvo.split()[1:] + alvo.split()[:1]))  # INEP: "OTAVIO RAMOS CAPITAO"
        if not c:
            import difflib
            q = difflib.get_close_matches(alvo, self.por, n=1, cutoff=0.88)
            c = self.por[q[0]] if q else None
        if not c:
            return None

        def nota(r):
            la, lo = no_numero(r, numero, bairro)
            n = 2 * (bairro in r["bairros"]) + (r["nome"].startswith(tipo + " ")) + (not r["nome"].startswith("Rodovia")) * .5
            if numero and any(abs(t[0] - numero) <= 60 for t in r["trechos"]):
                n += 1
            if perto:
                n -= ((la - perto[0]) ** 2 + (lo - perto[1]) ** 2) ** .5 * 300
            return n
        r = max(c, key=nota)
        return (r, *no_numero(r, numero, bairro))


def no_numero(r, numero=None, bairro=None):
    """Ponto da rua mais perto do número; sem número, o trecho no bairro citado; senão, o meio da rua."""
    tr = r["trechos"]
    if bairro and any(t[3] == bairro for t in tr):
        tr = [t for t in tr if t[3] == bairro]
        if not numero:
            m = tr[len(tr) // 2]
            return m[1], m[2]
    if numero and tr:
        m = min(tr, key=lambda t: abs(t[0] - numero))
        if abs(m[0] - numero) <= 400:
            return m[1], m[2]
    return r["lat"], r["lon"]


# ---------------------------------------------------------------- escolas (INEP)
class Remoto(io.RawIOBase):
    """Lê pedaços de um .zip grande pela internet sem baixar tudo."""

    def __init__(self, url):
        self.url, self.pos = url, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD", headers=UA), timeout=60) as r:
            self.tam = int(r.headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, o, w=0):
        self.pos = {0: 0, 1: self.pos, 2: self.tam}[w] + o
        return self.pos

    def readinto(self, b):
        if self.pos >= self.tam:
            return 0
        fim = min(self.tam, self.pos + len(b)) - 1
        d = abrir(self.url, h={"Range": f"bytes={self.pos}-{fim}"})
        b[:len(d)] = d
        self.pos += len(d)
        return len(d)


def ponto_ensino(nome, ensino):
    """Escola que o IBGE registrou pelo nome no Cadastro de Endereços."""
    comuns = {"ESCOLA", "MUNICIPAL", "CRECHE", "PROFESSOR", "PROFESSORA", "DOUTOR", "PADRE", "JOSE", "MARIA", "SANTA", "CENTRO", "DE", "DA", "DOS", "DO"}
    alvo = set(norm(nome).split()) - comuns
    for n, la, lo in ensino:
        igual = alvo & set(n.split())
        if len(igual) >= 2 or any(len(x) >= 7 and sum(x in m.split() for m, _, _ in ensino) == 1 for x in igual):
            return la, lo
    return None


def coletar_escolas(ruas, atual):
    """Usa o Censo mais novo que traga o endereço das escolas (o de 2025, por exemplo, não traz)."""
    base = (atual or {}).get("escolas_ano") or 0
    hoje = datetime.now(BRT).year
    for ano in range(hoje, max(base, 2023), -1):
        for url in (INEP.format(ano), INEP.format(f"{ano}_")):
            try:
                z = zipfile.ZipFile(io.BufferedReader(Remoto(url), 1 << 20))
            except Exception:  # noqa: BLE001
                continue
            nome = next((n for n in z.namelist() if re.search(r"(microdados_ed_basica|tabela_escola)_[^/]*\.csv$", n, re.I)), None)
            if not nome:
                continue
            with z.open(nome) as f:
                if b"DS_ENDERECO" not in f.readline():
                    print(f"Escolas: o Censo {ano} não traz endereço")
                    continue
            geo, saida = Ponto(ruas), []
            with z.open(nome) as f:
                for r in csv.DictReader(io.TextIOWrapper(f, "latin-1"), delimiter=";"):
                    if r.get("CO_MUNICIPIO") != IBGE or r["TP_DEPENDENCIA"] not in ("1", "2", "3") or r["TP_SITUACAO_FUNCIONAMENTO"] != "1":
                        continue
                    num = re.sub(r"\D", "", r["NU_ENDERECO"] or "")
                    b = ALIAS_BAIRRO.get(norm(r["NO_BAIRRO"]))
                    p = geo.achar(r["DS_ENDERECO"], int(num) if num else None, b)
                    pt, aprox = (p[1:] if p else ponto_ensino(r["NO_ENTIDADE"], atual.get("ensino") or [])), False
                    if not pt:
                        q = next((x for x in atual["bairros"] if x["nome"] == b), None)
                        pt, aprox = ((q["lat"], q["lon"]), True) if q else (None, False)
                    if not pt:
                        print("Escola sem ponto:", r["NO_ENTIDADE"], r["DS_ENDERECO"], file=sys.stderr)
                    saida.append({"codigo": r["CO_ENTIDADE"], "nome": nome_escola(r["NO_ENTIDADE"], {"2": "Estadual"}.get(r["TP_DEPENDENCIA"])), "rede": {"1": "Federal", "2": "Estadual", "3": "Municipal"}[r["TP_DEPENDENCIA"]],
                                  "endereco": (p[0]["nome"] if p else bonito(r["DS_ENDERECO"])) + (f", {num}" if num else ", s/nº"),
                                  "bairro": b or (p[0]["bairro"] if p else ""), "lat": pt[0] if pt else None, "lon": pt[1] if pt else None, "aprox": aprox})
            if len(saida) > 20:
                print(f"Escolas públicas (Censo {ano}): {len(saida)}")
                return saida, ano
    return (atual or {}).get("escolas") or [], base


# ---------------------------------------------------------------- saúde (CNES)
SIGLAS = {"UBS", "ESF", "USF", "SAMU", "CAPS", "CEREST", "CEO", "APAE", "ABA", "KM", "II", "III", "ARE", "CER", "AD", "DST", "HIV", "AIDS", "VISAVE", "CEPAT"}


def coletar_saude(ruas):
    h = {"Referer": "https://cnes.datasus.gov.br/pages/estabelecimentos/consulta.jsp"}
    lista = json.loads(abrir(f"{CNES}?municipio={IBGE[:6]}", h=h))
    # 1 = administração pública; 3 = entidade sem fins lucrativos. Consultório particular não entra.
    lista = [x for x in lista if x.get("atendeSus") == "S" and x.get("natJuridica") in ("1", "3")]
    geo, saida = Ponto(ruas), []
    for x in lista:
        d = json.loads(abrir(f"{CNES}/{x['id']}", h=h, tentativas=5))
        time.sleep(.3)
        if d.get("coMotivoDesab"):
            continue  # unidade desativada no CNES
        num = re.sub(r"\D", "", d.get("nuEndereco") or "")
        rua = re.sub(r"^R\s", "RUA ", d.get("noLogradouro") or "")
        try:
            lat, lon = float(d["nuLatitude"]), float(d["nuLongitude"])
            ok = dentro(lat, lon) and len(d["nuLatitude"]) > 7
        except (TypeError, ValueError):
            ok = False
        nb = norm(d.get("bairro"))  # o CNES corta o nome em 20 letras
        b = ALIAS_BAIRRO.get(nb) or next((v for a, v in ALIAS_BAIRRO.items() if len(nb) > 9 and a.startswith(nb)), None)
        p = geo.achar(rua, int(num) if num else None, b, (lat, lon) if ok else None)
        if p and ok and b not in p[0]["bairros"] and ((p[1] - lat) ** 2 + (p[2] - lon) ** 2) ** .5 > .012:
            p = None  # mais de 1 km de diferença: é outra rua com nome parecido
        if p:  # o endereço declarado vale mais que a coordenada digitada, que às vezes está errada
            lat, lon = p[1], p[2]
        elif not ok:
            continue
        nome = re.sub(r"UNIDADE BASICA DE SAUDE", "UBS", d["noFantasia"])
        nome = " ".join(w if w in SIGLAS else ACENTOS.get(w, w.title()) for w in nome.split())
        saida.append({"cnes": d["cnes"], "nome": re.sub(r" (De|Da|Do|Dos|As|A|Em|E) ", lambda m: m.group(0).lower(), nome), "tipo": bonito(d.get("dsTpUnidade") or ""),
                      "endereco": (p[0]["nome"] if p else bonito(rua)) + (f", {num}" if num else ", s/nº"),
                      "bairro": b or (p[0]["bairro"] if p else ""), "lat": round(lat, 5), "lon": round(lon, 5),
                      "id": x["id"], "gestao": "Municipal" if d.get("tpGestao") == "M" else "Estadual"})
    print(f"Unidades de saúde do SUS: {len(saida)}")
    return saida


def main(tudo=False):
    try:
        with open(DEST, encoding="utf-8") as fh:
            d = json.load(fh)
    except Exception:  # noqa: BLE001
        d, tudo = {"feito": {}}, True
    hoje = datetime.now(BRT).strftime("%Y-%m-%d")

    def venceu(parte, dias):
        v = d["feito"].get(parte)
        return tudo or not v or (datetime.now(BRT).date() - datetime.strptime(v, "%Y-%m-%d").date()).days >= dias

    def etapa(parte, dias, f):
        if not venceu(parte, dias):
            return
        try:
            f()
            d["feito"][parte] = hoje
        except Exception as e:  # noqa: BLE001
            print(f"ERRO lugares ({parte}): {e}", file=sys.stderr)  # fica a última lista boa

    def ruas():
        osm = coletar_osm()
        d["ruas"], d["bairros"], d["ensino"] = ruas_e_bairros(osm)
        d["pracas"] = [{"nome": n, "lat": p[0], "lon": p[1]} for n, p in sorted(osm["pracas"].items())]
        print(f"Ruas: {len(d['ruas'])}; bairros: {len(d['bairros'])}; praças e parques: {len(d['pracas'])}")

    def escolas():
        d["escolas"], d["escolas_ano"] = coletar_escolas(d["ruas"], {**d, "escolas_ano": 0} if tudo else d)

    def saude():
        d["saude"] = coletar_saude(d["ruas"])

    etapa("ruas", 30, ruas)
    etapa("escolas", 30, escolas)
    etapa("saude", 7, saude)
    if not d.get("ruas"):
        raise SystemExit("Sem lista de ruas: o mapa não pode ser montado.")
    d["fonte"] = "IBGE (CNEFE, Censo 2022), OpenStreetMap, INEP (Censo Escolar) e CNES/DataSUS"
    with open(DEST, "w", encoding="utf-8") as fh:
        json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main("tudo" in sys.argv[1:])
