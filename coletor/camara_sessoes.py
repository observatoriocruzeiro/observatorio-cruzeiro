"""Sessões da Câmara: notícias publicadas pela Câmara sobre as sessões, com resumo e link.

Fonte: site da Câmara Municipal (Comunicação > Últimas Notícias). Vídeos: TV Câmara.
Saída: dados/camara-sessoes.json (acumula; busca só o que é novo).
"""
import html
import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARQ = RAIZ / "dados/camara-sessoes.json"
BASE = "https://www.cmcruzeiro.sp.gov.br"
LISTA = BASE + "/index.php/comunicacao/sessoes?limit=50&start={}"
TV = "https://cruzeiro.tvcamara.app.br/"
SESSAO = re.compile(r"sess(ão|ões|ao|oes)", re.I)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ObservatorioCidadaoCruzeiro)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def texto(h):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style)[\s\S]*?</\1>", "", h)))).strip()


def artigo(url):
    h = get(url)
    m = re.search(r'<div[^>]*itemprop="articleBody"[^>]*>([\s\S]*?)</div>\s*(?:<ul class="pager|<nav|<div class="pagenav)', h) or \
        re.search(r'<div[^>]*class="[^"]*com-content-article__body[^"]*"[^>]*>([\s\S]*?)</div>', h)
    corpo = texto(m.group(1)) if m else ""
    if not corpo:
        t = texto(h)
        i = t.find("Acessos:")
        j = t.find("Artigo anterior")
        corpo = t[i + 9:j].strip() if i >= 0 else ""
        corpo = re.sub(r"^\d+\s*", "", corpo)
    pdfs = sorted(set(BASE + u if u.startswith("/") else u for u in re.findall(r'href="([^"]+\.pdf)"', m.group(1) if m else "")))
    return corpo, pdfs


def main(paginas=4):
    ant = json.loads(ARQ.read_text(encoding="utf-8")) if ARQ.exists() else {"sessoes": []}
    por = {s["url"]: s for s in ant["sessoes"]}
    novos = 0
    for p in range(paginas):
        try:
            h = get(LISTA.format(p * 50))
        except Exception as e:  # noqa: BLE001
            print(f"sessões: lista {p}: {e}", file=sys.stderr)
            break
        linhas = re.findall(r'<a href="(/index\.php/comunicacao/sessoes/[^"]+)">\s*([\s\S]*?)\s*</a>[\s\S]*?list-date[^>]*>\s*(\d{2})-(\d{2})-(\d{2})', h)
        if not linhas:
            break
        for href, titulo, dd, mm, aa in linhas:
            titulo = texto(titulo)
            if not SESSAO.search(titulo):
                continue
            url = BASE + href
            if url in por:
                continue
            try:
                corpo, pdfs = artigo(url)
            except Exception as e:  # noqa: BLE001
                print(f"sessões: {url}: {e}", file=sys.stderr)
                continue
            if corpo.startswith(titulo):
                corpo = corpo[len(titulo):].strip()
            por[url] = {"data": f"20{aa}-{mm}-{dd}", "titulo": titulo, "resumo": corpo[:700] + ("…" if len(corpo) > 700 else ""), "url": url, "pdfs": pdfs}
            novos += 1
    L = sorted(por.values(), key=lambda s: s["data"], reverse=True)
    ARQ.write_text(json.dumps({"atualizado": date.today().isoformat(), "fonte": BASE + "/index.php/comunicacao/sessoes", "tv": TV, "sessoes": L}, ensure_ascii=False, indent=1), encoding="utf-8")
    print("sessões:", len(L), "no total,", novos, "novas")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 4)
