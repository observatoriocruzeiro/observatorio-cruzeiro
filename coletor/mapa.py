"""Mapa "O que tem na sua rua?": põe no lugar certo o que a Prefeitura e o SAAE contratam e pagam.

Lê o que o robô já coletou (licitações, contratos, emendas, escolas) e os empenhos do portal, acha no
texto oficial a rua, o bairro, a praça, a escola ou a unidade de saúde, e grava dados/mapa.json.

Regras de privacidade:
- pagamento a pessoa física aparece sem nome e sem o texto do empenho, e nunca com a rua: só em prédio
  público ou no meio do bairro;
- salários, diárias, auxílios, indenizações e sentenças judiciais ficam fora;
- abrigos e serviços de acolhimento ficam fora do mapa, para proteger quem mora neles;
- endereço de sede de empresa ou de residência citado no texto é ignorado.

Uso: python3 coletor/mapa.py              (empenhos do ano atual e do anterior + mapa)
     python3 coletor/mapa.py 2019-2026    (recarrega os empenhos desses anos)
     SO_MAPA=1 python3 coletor/mapa.py    (só remonta o mapa, sem internet)
"""
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mapa_lugares as ml  # noqa: E402
from coletar import BRT, ENTIDADES, PORTAL, digitos, get, natureza, reais  # noqa: E402
from mapa_lugares import LIGA, TITULOS, norm, nucleo, no_numero  # noqa: E402

DADOS = os.path.join(ml.RAIZ, "dados")
VIAS = {"RUA", "RUAS", "AVENIDA", "AVENIDAS", "ALAMEDA", "TRAVESSA", "VIELA", "ESTRADA", "RODOVIA", "LADEIRA"}

SIGILO = re.compile(r"ABRIGO (INSTITUCIONAL|MUNICIPAL|PROVISORIO|DE MENOR|PARA (MENOR|CRIANCA|MULHER|IDOSO))|ACOLHIMENTO|CASA DE PASSAGEM|CASA LAR\b|"
                    r"VITIMAS? DE VIOLENCIA|ALUGUEL SOCIAL|SARGENTO (DO )?TIRO|RESIDENCIA D[EO] SARGENTO|FIM RESIDENCIAL|FINS RESIDENCIAIS|RESIDENCIA OFICIAL|MEDIDA PROTETIVA")
# Naturezas de despesa que falam de pessoas, não de lugares.
FORA = re.compile(r"VENCIMENTO|SALARIO|OBRIGAC|DIARIA|SENTENCA|INDENIZA|RESTITUI|AUXILIO|PENSAO|PENSIONIST|APOSENT|GRATIFICA|FERIAS|RESCIS|PASSAGE|ESTAGI|"
                  r"BENEFICIO|DISTRIBUICAO GRATUITA|TRIBUT|CONTRIBUIC|MULTA|JUROS|AMORTIZA|HORAS? EXTRA|ADIANTAMENTO|BOLSA")
SEDE = re.compile(r"(SEDIAD|COM SEDE|ESTABELECID|RESIDENT|DOMICILIAD|INSCRIT)\w*( \w+){0,5} ?$")
OBRA = re.compile(r"\b(OBRAS?|PAVIMENTA\w*|RECAPE\w*|DRENAGEM|REFORMA\w*|CONSTRU(CAO|IR)|AMPLIACAO|REVITALIZA\w*|CALCADAS?|CALCAMENTO|URBANIZA\w*|INFRAESTRUTURA|"
                  r"TAPA BURACOS?|READEQUA\w*|COBERTURA DA QUADRA|MURO|GALERIAS?|ADUTORA|REDE DE ESGOTO|ILUMINACAO PUBLICA EM LED|EXPANSAO)\b")
NAO_OBRA = re.compile(r"^\W*(\w+ ){0,12}(AQUISICAO|COMPRA|LOCACAO|FORNECIMENTO DE ENERGIA)\b|MATERIAL DE CONSTRUCAO|MATERIAIS DE CONSTRUCAO|LARVICIDA|GERENCIADORA|\bMONITOR\b|CONFERENCIA|ROEDORES|PONTO ELETRONICO|FREQUENCIA|TECNOLOGIA DA INFORMACAO|SOFTWARE|MAQUINAS PESADAS|TRANSFORMACAO DIGITAL")


class Localizador:
    def __init__(self, d):
        self.d = d
        self.ruas = defaultdict(list)
        for i, r in enumerate(d["ruas"]):
            r["id"] = f"r{i}"
            p = r["chave"].split()
            for k in {tuple(nucleo(p).split()), tuple(p)}:
                self.ruas[k].append(r)
        self.maior = max(map(len, self.ruas))
        self.nomes = {" ".join(k): k for k in self.ruas if len(k) >= 2}
        self.bairro = {b["nome"]: b for b in d["bairros"]}
        self.alias = sorted(((norm(a), b["nome"]) for b in d["bairros"] for a in b["alias"]), key=lambda x: -len(x[0]))
        self.publicos = []  # (expressão, tipo, registro)
        comuns = {"ESCOLA", "MUNICIPAL", "ESTADUAL", "CRECHE", "CENTRO", "CAIC", "ETEC"} | TITULOS | LIGA
        for e in d["escolas"]:
            if e["lat"] is None or "junto à" in e["nome"]:
                continue
            p = [x for x in norm(re.sub(r"\(.*?\)", "", e["nome"])).split() if x not in comuns]
            # "OLIVIA CARUSO", "MARIA LEONOR COSTA": precisa das duas primeiras palavras e de uma palavra de escola antes.
            miolo = r" (?:(?:DE|DA|DO) )?".join(p[:2])
            self.publicos.append((re.compile(r"\b(?:ESCOLA|CRECHE|EMEIEF|EMEIF|EMEI|EMEF|EM|E M|EE|CAIC|UNIDADE ESCOLAR)\b(?: \w+){0,5}? " + miolo + r"\b"), "escola", e))
            # Nome que só uma escola tem ("Escola Girlene", "Creche Manoela").
            if len(p[0]) >= 6 and sum(p[0] in norm(o["nome"]).split() for o in d["escolas"]) == 1:
                self.publicos.append((re.compile(r"\b(?:ESCOLAS?|CRECHE|EMEIEF|EMEIF|EMEI|EMEF|EM|E M)\b(?: (?:MUNICIPAL|PROFESSORA?|DE|DA|DO)){0,3} " + p[0] + r"\b"), "escola", e))
        self.publicos.append((re.compile(r"\bCAIC\b"), "escola", next((e for e in d["escolas"] if "CAIC" in e["nome"] and e["lat"]), None)))
        saude = {s["nome"]: s for s in d["saude"]}

        def s(rx, *nomes):
            for n in nomes:
                if n in saude:
                    self.publicos.append((re.compile(rx), "saude", saude[n]))
                    return
        u = r"\b(?:UBS|ESF|USF|POSTO(?: DE SAUDE)?|UNIDADE BASICA(?: DE SAUDE)?|UNIDADE DE SAUDE)\b(?: \w+){0,4}? "
        for rx, nome in ((u + r"KM ?0?4\b", "ESF KM 4"), (u + r"(?:VILA )?PONTILHAO", "ESF KM 4"), (u + r"VILA LOYELO", "ESF III Vila Loyelo"),
                         (u + r"(?:VILA )?PAULO ROMEU", "ESF Vila Paulo Romeu"), (u + r"(?:DA |DE )?SANTA CECILIA", "USF Santa Cecília"),
                         (u + r"LAGOA DOURADA", "ESF Lagoa Dourada"), (u + r"(?:VILA )?NOVA CRUZEIRO", "ESF Nova Cruzeiro"), (u + r"VARZEA ALEGRE", "ESF Várzea Alegre Zona Rural"),
                         (u + r"VILA (?:DOUTOR )?(?:JOAO )?BATISTA(?: PARTE BAIXA)?", "ESF Vila Batista Parte Baixa"), (u + r"VILA BRASIL", "ESF Vila Brasil"),
                         (u + r"(?:VILA )?CRISPIM", "ESF Vila Crispim"), (u + r"(?:BAIRRO )?(?:DO )?ITAGACABA", "UBS Itagaçaba"), (u + r"JARDIM AMERICA", "UBS Jardim América"),
                         (u + r"JARDIM PARAISO", "UBS Jardim Paraíso"), (r"\bSANTA CASA\b", "Santa Casa de Cruzeiro"), (r"\bSAMU\b", "SAMU 192 Cruzeiro"),
                         (r"\bCAPS AD\b", "CAPS AD Álcool e Drogas"), (r"\bCAPS\b(?! AD)", "CAPS Centro de Atenção Psicossocial de Cruzeiro"), (r"\bAPAE\b", "APAE Cruzeiro"),
                         (r"\bBRACOS ABERTOS\b", "ABA"), (r"\bCEPAT\b", "CEPAT DST HIV AIDS Hepatites Virais"), (r"\b(?:AMBULATORIO REGIONAL DE ESPECIALIDADES|DO ARE|NO ARE)\b", "Ambulatório Regional de Especialidades ARE II"),
                         (r"\bCEREST\b", "CEREST Centro de Referência em Saúde do Trabalhador")):
            s(rx, nome)
        pr = {p["nome"]: p for p in d["pracas"]}
        for rx, nome in ((r"\bPRACA (?:DOUTOR )?ANTERO(?: NEVES)?(?: ARANTES)?", "Praça Dr. Antero Neves Arantes"), (r"\bPRACA (?:NOVE|9|09) DE JULHO", "Praça Nove de Julho"),
                         (r"\bPRACA DA BIBLIA", "Praça da Bíblia"), (r"\bPRACA (?:JOAO )?XXIII", "Praça João XXIII"), (r"\b(?:SANTO|STO) CRUZEIRO\b", "Praça João XXIII"),
                         (r"\bPRACA SANTA CECILIA", "Praça Santa Cecília"), (r"\bPRACA SAO CRISTOVAO", "Praça São Cristóvão"),
                         (r"\bBOSQUE MUNICIPAL", "Bosque Municipal"), (r"\bROTUNDA\b", "Centro Cultural Rotunda"), (r"\bMUSEU (?:MUNICIPAL )?MAJOR NOVAES", "Museu Major Novaes")):
            if nome in pr:
                self.publicos.append((re.compile(rx), "praca", pr[nome]))

        # Prédios públicos sem cadastro próprio: endereço que consta nos próprios contratos da Prefeitura.
        for rx, nome, rua, num in ((r"\bCAPITOLIO\b", "Teatro Capitólio", "ANTONIO PENIDO", 636), (r"\bCOZINHA PILOTO\b", "Cozinha Piloto", "IPIRANGA", 1060),
                                   (r"\b(?:DOUTOR )?ARNOLFO AZEVEDO\b", "Escola Dr. Arnolfo Azevedo", "NOVAES", 126)):
            x = next((x for x in self.ruas.get(tuple(rua.split()), []) if num != 126 or x["chave"] == "MAJOR NOVAES"), None)
            if x:
                la, lo = no_numero(x, num)
                self.publicos.append((re.compile(rx), "praca", {"nome": nome, "lat": la, "lon": lo, "bairro": x["bairro"]}))

    # ---- partes do texto
    def _rua(self, palavras):
        """Maior nome de rua do cadastro que começa em palavras[0]. Devolve (registros, quantas palavras usou)."""
        for n in range(min(self.maior + 3, len(palavras)), 0, -1):
            p = palavras[:n]
            if p[-1] in LIGA or p[-1] in TITULOS:
                continue
            for k in (tuple(p), tuple(nucleo(p).split())):
                if k in self.ruas and (len(k) > 1 or len(k[0]) > 4):
                    return self.ruas[k], n
        # Grafia um pouco diferente (GROKE/GROK, VARELLA/VARELA)
        import difflib
        for n in (5, 4, 3, 2):
            if len(palavras) < n or palavras[n - 1] in LIGA:
                continue
            alvo = nucleo(palavras[:n])
            if len(alvo) < 9:
                continue
            q = difflib.get_close_matches(alvo, self.nomes, n=1, cutoff=0.9)
            if q:
                return self.ruas[self.nomes[q[0]]], n
        return None, 0

    def _bairros(self, t):
        achados, usado = [], []
        for a, nome in self.alias:
            for m in re.finditer(r"\b" + re.escape(a) + r"\b", t):
                if any(x < m.end() and m.start() < y for x, y in usado):
                    continue
                antes, depois = t[:m.start()].split()[-1:], t[m.end():].split()[:1]
                antes, depois = antes[0] if antes else "", depois[0] if depois else ""
                if a == "CENTRO" and not (antes == "BAIRRO" or depois in ("", "CRUZEIRO", "NESTA", "NESTE", "COM", "CEP", "PARA", "DESTINADO", "PRORROGACAO")
                                          or re.match(r"\d", antes)) or a == "CENTRO" and depois in LIGA:
                    continue
                # "RUA SAO JOSE", "ESCOLA SANTA LUZIA", "CRECHE SANTA CECILIA": é nome de outra coisa.
                if not a.startswith(("VILA", "JARDIM", "PARQUE", "LAGOA", "KM", "II ")) and antes in (VIAS | TITULOS | {"ESCOLA", "CRECHE", "PRACA", "MUNICIPAL", "CLINICA", "VELORIO", "PAROQUIA", "IGREJA", "HOSPITAL", "FAZENDA", "SITIO"}):
                    continue
                if a in ("SAO JOSE", "BELA VISTA", "BATEDOR", "SANTA LUZIA", "VISTA ALEGRE", "ENTRE RIOS", "CANTAGALO", "AGUA LIMPA") and antes not in ("BAIRRO", "VILA", "NO", "NA", "DO", "DA"):
                    continue
                if a in ("SAO JOSE", "ENTRE RIOS", "BATEDOR") and antes != "BAIRRO":
                    continue
                usado.append((m.start(), m.end()))
                if nome not in achados:
                    achados.append(nome)
        return achados

    def achar(self, texto, so_publico=False):
        """Lista de lugares citados no texto: [{id, tipo, nome, lat, lon, aprox}]."""
        bruto = str(texto or "")
        t = norm(bruto)
        if SIGILO.search(t):
            return None
        if re.search(r"TRANSPORTE ESCOLAR|COLISAO|SINISTRO|PRESIDENTE DUTRA", t):
            return []  # serviço da cidade toda (a lista de escolas atendidas não é o local do gasto) ou batida de carro na estrada
        # Aluguel: vale o endereço do imóvel, porque a unidade pode ter mudado de lugar depois.
        aluguel = re.search(r"LOCACAO (NAO RESIDENCIAL |EM PARTE )?(DE |DO )?(\w+ )?IMOVEL|IMOVEL (SITUADO|LOCALIZADO|PARA|SITO)|DESTINA SE", t) and re.search(r"\b(RUA|AVENIDA)\b", t)
        lugares = {}

        def por(id_, tipo, nome, lat, lon, bairro="", aprox=False):
            lugares.setdefault(id_, {"id": id_, "tipo": tipo, "nome": nome, "lat": round(lat, 5), "lon": round(lon, 5), "bairro": bairro, "aprox": aprox})
        for rx, tipo, x in self.publicos:
            if x and not (aluguel and tipo != "praca") and rx.search(t):
                por({"escola": "e", "saude": "s", "praca": "p"}[tipo] + str(x.get("codigo") or x.get("cnes") or norm(x["nome"]).replace(" ", "-").lower()),
                    tipo, x["nome"], x["lat"], x["lon"], x.get("bairro", ""), bool(x.get("aprox")))
        bairros = self._bairros(t)
        predios, lugares = lugares, {}
        if not so_publico and not any(l["tipo"] == "praca" for l in predios.values()):
            # Separa por pontuação para ler listas ("RUAS A, B E C") sem emendar um nome no outro.
            pedacos = [norm(x) for x in re.split(r"[,;:/()|–—“”\"]|\s-\s|\.\s(?=[A-ZÀ-Ý])(?<!\b[A-Za-z]{2}\.\s)(?<!\b[A-Za-z]{3}\.\s)(?<!\b[A-Za-z]{4}\.\s)|\s[eE]\s(?=[A-Z])", bruto)]
            corrido, lista = "", False
            for i, ped in enumerate(pedacos):
                w = ped.split()
                j, achou = 0, False
                while j < len(w):
                    if w[j] in VIAS:
                        lista = w[j] in ("RUAS", "AVENIDAS")
                        ini = j + 1
                    elif lista and j == 0:
                        ini = 0
                    else:
                        j += 1
                        continue
                    resto = w[ini:] or (pedacos[i + 1].split() if i + 1 < len(pedacos) else [])
                    if resto[:1] == ["ALAMEDA"]:
                        resto = resto[1:]
                    if SEDE.search((corrido + " " + " ".join(w[:j])).strip()):
                        j = ini + 1
                        continue
                    regs, n = self._rua(resto)
                    if regs and regs[0]["chave"] == "CRUZEIRO" and w[j] not in VIAS - {"RUA", "RUAS"}:
                        regs = None  # "na rua, Cruzeiro/SP" não é a Avenida Cruzeiro
                    if regs:
                        achou = True
                        num = None
                        m = re.match(r"(?:N |NO |NR |NUMERO )?(\d{1,5})\b", " ".join(resto[n:]) or (pedacos[i + 1] if i + 1 < len(pedacos) else ""))
                        if m and not lista:
                            num = int(m.group(1))
                        r = max(regs, key=lambda r: 2 * any(b in r["bairros"] for b in bairros) + bool(num and any(abs(x[0] - num) < 60 for x in r["trechos"])) + (not r["nome"].startswith("Rodovia")) * .5)
                        b = next((b for b in bairros if b in r["bairros"]), None)
                        lat, lon = no_numero(r, num, b)
                        por(r["id"] + (f"-{num}" if num else ""), "rua", r["nome"] + (f", {num}" if num else ""), lat, lon, b or r["bairro"])
                        lugares[r["id"] + (f"-{num}" if num else "")]["rua"] = r["id"]
                        j = ini + n
                    else:
                        j = ini + 1
                if lista and not achou and i and not (w and w[0] in VIAS):
                    lista = len(w) == 0
                corrido = (corrido + " " + ped)[-120:]
        # Prédio e rua no mesmo texto: se a rua passa no prédio, fica o prédio. Se é outra rua, o prédio
        # funcionava em outro endereço na época, e vale a rua escrita no documento.
        if predios:
            def passa(l):
                rua = next(x for x in self.d["ruas"] if x["id"] == l["rua"])
                return any(abs(a - p["lat"]) < .0025 and abs(b - p["lon"]) < .0025 for p in predios.values()
                           for a, b in [(rua["lat"], rua["lon"])] + [(t[1], t[2]) for t in rua["trechos"]])
            if not lugares or any(p["aprox"] for p in predios.values()) or any(passa(l) for l in lugares.values()):
                lugares = predios
        if not lugares:
            for b in bairros[:6]:
                x = self.bairro[b]
                por("b-" + norm(b).replace(" ", "-").lower(), "bairro", b, x["lat"], x["lon"], b, True)
        return list(lugares.values())


# ---------------------------------------------------------------- empenhos
def limpar(t):
    t = re.sub(r"\s+", " ", str(t or "")).strip()
    t = re.sub(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b", "", t)  # CPF
    t = re.sub(r"(?i)\b(locat[aá]ri[oa]s?|locador(?:a|es)?|propriet[aá]ri[oa]s?) ?:.*$", "", t).strip()
    t = re.sub(r"\(?\b(?:SR|SRA|Sr|Sra)\.?ª? (?!Vereador|VEREADOR|Prefeito|PREFEITO)[A-ZÀ-Ý][\wÀ-ÿ]+(?: [A-ZÀ-Ý][\wÀ-ÿ]+)*\)?", "", t)
    return re.sub(r"(?i)\besp[oó]lio de [A-ZÀ-Ý ]+?(?= O IM[OÓ]VEL| CONTRATO|[,.;]|$)", "Proprietário pessoa física.", t)


def nome_empresa(n):
    """O nome do MEI traz o CPF ou o começo do CNPJ do dono: tira o número."""
    return re.sub(r"\s*\b\d{11}\b|^\d{2}\.\d{3}\.\d{3} ", "", str(n or "")).strip()


def baixar_empenhos(anos, loc):
    for ano in anos:
        saida, total, sem = [], 0, 0
        for chave, ent in ENTIDADES.items():
            emp = get("execucao/empenhos/empenhos", {"ano": ano, "id_entidade": ent["id"], "dt_inicio_mes": "", "dt_final_mes": ""}, timeout=300)["empenhos"]
            soma = defaultdict(lambda: {"empenhado": 0.0, "pago": 0.0, "n": 0})
            for x in emp:
                nd = len(digitos(x.get("documento_formatado")))
                nat, txt = re.sub(r"\s+", " ", natureza(x.get("objeto"))), x.get("objeto") or ""
                total += 1
                if nd not in (11, 14) or x.get("documento_formatado") == ent["cnpj_proprio"] or FORA.search(norm(nat)):
                    continue
                desc = limpar(txt.split(" : ", 1)[1] if " : " in txt else txt)
                if re.search(r"DECISOES? JUDICIA|MANDADO DE SEGURANCA|\bSERVIDORA?\b.*\bSENHORA?\b|PACIENTE \w+", norm(desc)):
                    continue
                pf = nd == 11
                lugares = loc.achar(desc, so_publico=pf)
                if not lugares:
                    sem += 1
                    continue
                ve, vp = reais(x["vl_empenhado_per"]), reais(x["vl_pago_per"])
                if ve <= 0 and vp <= 0:
                    continue  # anulado no ano
                # Conta de luz, aluguel e compras repetidas viram uma linha só: mesmo lugar, mesma despesa, mesmo credor.
                k = (tuple(l["id"] for l in lugares), nat, "" if pf else x.get("nome_razao"))
                s = soma[k]
                s["empenhado"] += ve
                s["pago"] += vp
                s["n"] += 1
                s.setdefault("lugares", lugares)
                s.setdefault("texto", "" if pf else desc[:260])
                s.setdefault("natureza", nat)
                s.setdefault("credor", "Pessoa física" if pf else nome_empresa(x.get("nome_razao")))
                s["ultimo"] = max(s.get("ultimo", ""), (x.get("dt_empenho") or "")[:10])
            for s in soma.values():
                saida.append({"orgao": chave, "ano": ano, **s, "empenhado": round(s["empenhado"], 2), "pago": round(s["pago"], 2)})
        with open(os.path.join(DADOS, f"mapa-empenhos-{ano}.json"), "w", encoding="utf-8") as fh:
            json.dump({"ano": ano, "empenhos_lidos": total, "sem_local": sem, "itens": saida}, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"Empenhos {ano}: {total} lidos, {sum(s['n'] for s in saida)} com local, {len(saida)} linhas")


# ---------------------------------------------------------------- mapa
def ler(nome, padrao=None):
    try:
        with open(os.path.join(DADOS, nome), encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        return padrao


def eh_obra(t):
    t = re.sub(r"\bMAO DE OBRA\b", " ", norm(t))[:300]
    return bool(OBRA.search(t)) and not NAO_OBRA.search(t)


def sem_nome_pf(objeto, contratados):
    """Tira do texto o nome de pessoa física contratada (dono de imóvel alugado, artista, instrutor)."""
    for n in contratados:
        if n and len(n) > 6:
            objeto = re.sub(re.escape(n.strip()), "pessoa física", objeto, flags=re.I)
    return limpar(objeto)


def montar(loc):
    lugares, itens, sem_local = {}, [], []
    contagem = Counter()

    def por(item, texto, exige=True):
        achados = loc.achar(texto)
        if achados is None:
            contagem["sigilo"] += 1
            return
        if not achados:
            contagem["sem_local"] += 1
            if exige:
                sem_local.append({k: v for k, v in item.items() if k in ("t", "ano", "txt", "v", "sit", "url", "org", "pg")})
            return
        for l in achados:
            lugares.setdefault(l["id"], l)
        item["l"] = [l["id"] for l in achados]
        itens.append(item)

    contratos_vistos = set()
    chave_c = lambda org, c: (org, c.get("numero"), re.sub(r"\s", "", c.get("processo") or ""))  # noqa: E731
    contratos = {}
    for org in ENTIDADES:
        fontes = [d for f in sorted(glob.glob(os.path.join(DADOS, f"{org}-20[0-9][0-9].json"))) for d in ler(os.path.basename(f)).get("contratos", [])]
        if org == "saae":
            fontes += [c for v in (ler("saae-contratos-antigos.json", {}) or {}).values() if isinstance(v, list) for c in v if isinstance(c, dict) and "objeto" in c]
        for c in fontes:
            contratos[chave_c(org, c)] = c
    por_proc = defaultdict(list)
    for k, c in contratos.items():
        if k[2]:
            por_proc[(k[0], k[2])].append(c)

    for org in ENTIDADES:
        for f in sorted(glob.glob(os.path.join(DADOS, f"licitacoes-{org}-20[0-9][0-9].json"))):
            d = ler(os.path.basename(f))
            for x in d["licitacoes"]:
                cs = por_proc.get((org, x["processo"]), [])
                obj = sem_nome_pf(x["objeto"], [v["nome"] for v in x["vencedores"] if v["pessoa_fisica"]])
                obra = eh_obra(obj)
                venc = list(dict.fromkeys("Pessoa física" if v["pessoa_fisica"] else nome_empresa(v["nome"]) for v in x["vencedores"]))[:4]
                val = sum(c["valor_total"] for c in cs) or x["valor_homologado"] or x["valor_estimado"]
                item = {"t": "obra" if obra else "contrato", "org": org, "ano": d["ano"], "txt": obj[:400], "v": round(val or 0, 2),
                        "vr": "contratado" if cs else "homologado" if x["valor_homologado"] else "estimado",
                        "sit": (cs[0]["situacao"] and "Contrato: " + "; ".join(sorted({c["situacao"].lower() for c in cs if c["situacao"]}))) if cs else "Licitação " + x["situacao"].lower(),
                        "quem": venc, "url": f"{PORTAL}/licitacoes/processo/{x['id']}", "ref": f"Processo {x['processo']}"}
                contratos_vistos.update(chave_c(org, c) for c in cs)
                por(item, x["objeto"], exige=obra)
    for (org, num, proc), c in contratos.items():
        if (org, num, proc) in contratos_vistos:
            continue
        obj = sem_nome_pf(c["objeto"], [c["contratado"]] if c["pessoa_fisica"] else [])
        obra = eh_obra(obj)
        ano = int((c.get("assinatura") or c.get("inicio") or "0000")[:4])
        if not ano:
            continue
        por({"t": "obra" if obra else "contrato", "org": org, "ano": ano, "txt": obj[:400], "v": round(c["valor_total"] or 0, 2), "vr": "contratado",
             "sit": "Contrato: " + (c["situacao"] or "situação não informada").lower(), "quem": ["Pessoa física" if c["pessoa_fisica"] else nome_empresa(c["contratado"])],
             "url": c.get("pdf") or PORTAL + "/licitacoes/contratos", "ref": f"Contrato {num}"}, c["objeto"], exige=obra)

    for e in (ler("emendas-portal.json", {}) or {}).get("emendas", []):
        txt = limpar(e["objeto"])
        item = {"t": "emenda", "org": "prefeitura", "ano": e["ano"], "txt": txt[:400], "v": e["indicado"], "vr": "indicado", "pg": e["pago"],
                "sit": e["situacao"], "quem": [], "url": PORTAL + "/emendas-parlamentares", "ref": f"Emenda {e['esfera']} {e['numero']}"}
        # O objeto manda; o histórico do empenho só entra quando o objeto não diz o lugar.
        fonte = txt + " . " + re.sub(r"- [\d./-]+$", "", e.get("beneficiario") or "")
        if not loc.achar(fonte):
            fonte = " . ".join(limpar(i["historico"]) for i in e["empenhos"] if "CNPJ" not in (i["historico"] or "").upper()) or fonte
        por(item, fonte)

    lidos = sem = 0
    for f in sorted(glob.glob(os.path.join(DADOS, "mapa-empenhos-20[0-9][0-9].json"))):
        d = ler(os.path.basename(f))
        lidos += d["empenhos_lidos"]
        sem += d["sem_local"]
        for s in d["itens"]:
            for l in s["lugares"]:
                lugares.setdefault(l["id"], l)
            itens.append({"t": "pagamento", "org": s["orgao"], "ano": s["ano"], "txt": s["texto"], "nat": s["natureza"], "v": s["pago"], "vr": "pago", "emp": s["empenhado"], "n": s["n"],
                          "sit": "Pago" if s["pago"] >= s["empenhado"] * .98 and s["pago"] > 0 else "Pago em parte" if s["pago"] > 0 else "Empenhado, ainda não pago no ano",
                          "quem": [s["credor"]], "url": PORTAL, "l": [l["id"] for l in s["lugares"]]})

    infra = {str(x["codigo"]): x for x in (ler("educacao-escolas.json", {}) or {}).get("escolas", [])}
    ideb = defaultdict(dict)
    dideb = ler("educacao-ideb.json", {}) or {}
    for et, v in dideb.get("etapas", {}).items():
        for x in v["escolas"]:
            ideb[str(x["codigo"])][et] = {"nota": x["ideb"].get(str(dideb["ultimo"])), "rot": v["rotulo"]}
    for e in loc.d["escolas"]:
        if e["lat"] is None:
            sem_local.append({"t": "escola", "org": "educacao", "txt": e["nome"], "sit": e["rede"]})
            continue
        i = "e" + e["codigo"]
        lugares[i] = {"id": i, "tipo": "escola", "nome": e["nome"], "lat": e["lat"], "lon": e["lon"], "bairro": e["bairro"], "aprox": bool(e.get("aprox"))}
        x = infra.get(e["codigo"], {})
        itens.append({"t": "escola", "org": e["rede"], "txt": e["endereco"], "alunos": x.get("alunos"), "l": [i],
                      "ideb": [[v["rot"], v["nota"]] for v in ideb.get(e["codigo"], {}).values() if v["nota"]], "ideb_ano": dideb.get("ultimo"),
                      "sit": "Em funcionamento", "url": "educacao.html" if e["rede"] == "Municipal" else "https://www.gov.br/inep/pt-br/acesso-a-informacao/dados-abertos/microdados/censo-escolar"})
    for s in loc.d["saude"]:
        i = "s" + s["cnes"]
        lugares[i] = {"id": i, "tipo": "saude", "nome": s["nome"], "lat": s["lat"], "lon": s["lon"], "bairro": s["bairro"], "aprox": False}
        itens.append({"t": "saude", "org": s["gestao"], "txt": s["endereco"], "tipo": s["tipo"], "l": [i], "sit": "Ativa no CNES",
                      "url": f"https://cnes.datasus.gov.br/pages/estabelecimentos/ficha/index.jsp?coUnidade={s['id']}", "ref": f"CNES {s['cnes']}"})

    usados = {i for x in itens for i in x["l"]}
    saida = {
        "atualizado_em": datetime.now(BRT).strftime("%Y-%m-%dT%H:%M:%S-03:00"),
        "fonte": PORTAL,
        "numeros": {"empenhos_lidos": lidos, "empenhos_sem_local": sem, "protegidos": contagem["sigilo"]},
        "lugares": {i: {k: v for k, v in l.items() if k != "id" and v not in ("", False)} for i, l in lugares.items() if i in usados},
        "itens": itens,
        "sem_local": sorted(sem_local, key=lambda x: (-(x.get("ano") or 0), -(x.get("v") or 0))),
        "ruas": [[r["nome"], r["bairro"], r["lat"], r["lon"], r["id"]] for r in loc.d["ruas"]],
        "bairros": [[b["nome"], b["lat"], b["lon"]] for b in loc.d["bairros"]],
    }
    with open(os.path.join(DADOS, "mapa.json"), "w", encoding="utf-8") as fh:
        json.dump(saida, fh, ensure_ascii=False, separators=(",", ":"))
    print("Mapa:", dict(Counter(x["t"] for x in itens)), "| lugares:", len(saida["lugares"]), "| sem local:", len(sem_local), "| protegidos:", contagem["sigilo"])


def main(anos=None):
    so_mapa = os.environ.get("SO_MAPA")
    if not so_mapa:
        ml.main()
    loc = Localizador(ler("mapa-lugares.json"))
    if not so_mapa:
        atual = datetime.now(BRT).year
        for ano in anos or [atual - 1, atual]:
            try:
                baixar_empenhos([ano], loc)
            except Exception as e:  # noqa: BLE001
                print(f"ERRO empenhos do mapa {ano}: {e}", file=sys.stderr)  # fica o arquivo anterior
    montar(loc)


if __name__ == "__main__":
    faixa = None
    if len(sys.argv) > 1:
        a, _, b = sys.argv[1].partition("-")
        faixa = list(range(int(a), int(b or a) + 1))
    main(faixa)
