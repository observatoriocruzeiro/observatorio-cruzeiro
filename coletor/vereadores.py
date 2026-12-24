"""Atualiza os contatos dos vereadores a partir do site da Câmara (roda uma vez por mês).

Lê a página Vereadores e a página de cada um; atualiza e-mail, celular e rede social quando encontrados.
Nome, partido e cargo na Mesa vêm da lista da Câmara. Se o site não responder, mantém o arquivo atual.
"""
import base64
import html
import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARQ = RAIZ / "dados/vereadores.json"
BASE = "https://www.cmcruzeiro.sp.gov.br"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ObservatorioCidadaoCruzeiro)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def b64(s):
    try:
        return base64.b64decode(s + "=" * (-len(s) % 4)).decode("utf-8")
    except Exception:  # noqa: BLE001
        return ""


def main():
    atual = json.loads(ARQ.read_text(encoding="utf-8"))
    por_slug = {v["pagina"].rstrip("/").rsplit("/", 1)[-1]: v for v in atual["vereadores"]}
    try:
        lista = get(BASE + "/index.php/vereadores")
    except Exception as e:  # noqa: BLE001
        print(f"vereadores: site da Câmara fora do ar ({e}); mantendo os contatos atuais", file=sys.stderr)
        return
    slugs = list(dict.fromkeys(re.findall(r'href="[^"]*/mesa-diretora-vereadores/([^"/?#]+)"', lista)))
    if len(slugs) < 10:
        print(f"vereadores: só {len(slugs)} links encontrados; mantendo os contatos atuais", file=sys.stderr)
        return
    novos = []
    for s in slugs:
        url = f"{BASE}/index.php/mesa-diretora-vereadores/{s}"
        v = dict(por_slug.get(s) or {"nome": s.replace("-", " ").title(), "completo": "", "partido": "", "mesa": "", "email": "", "celular": "", "rede": ""})
        v["pagina"] = url
        try:
            h = get(url)
        except Exception as e:  # noqa: BLE001
            print(f"vereadores: {s}: {e}", file=sys.stderr)
            novos.append(v)
            continue
        mails = []
        for tag in re.findall(r"<joomla-hidden-mail[^>]*>", h):
            f = re.search(r'first="([^"]+)"', tag)
            l = re.search(r'last="([^"]+)"', tag)
            if f and l:
                m = b64(f.group(1)) + "@" + b64(l.group(1))
                if m not in mails and "comunicacao@" not in m:
                    mails.append(m)
        if mails:
            v["email"] = mails[0]
        texto = html.unescape(re.sub(r"<[^>]+>", " ", h))
        cel = [t for t in re.findall(r"\(\d{2}\)\s?9\s?\d{4}[-\s]?\d{4}", texto)]
        if cel:
            n = re.sub(r"\D", "", cel[0])
            v["celular"] = f"({n[:2]}) {n[2:7]}-{n[7:]}"
        ig = [u for u in re.findall(r'href="(https?://(?:www\.)?instagram\.com/[^"]+)"', h) if "cmcruzeiro" not in u]
        if ig:
            v["rede"] = ig[0]
        novos.append(v)
    ordem = {"Presidente": 0, "Vice-presidente": 1, "1º Secretário": 2, "2º Secretário": 3}
    novos.sort(key=lambda v: (ordem.get(v.get("mesa"), 9), v["nome"]))
    atual["vereadores"] = novos
    atual["atualizado"] = date.today().isoformat()
    ARQ.write_text(json.dumps(atual, ensure_ascii=False, indent=1), encoding="utf-8")
    print("vereadores:", len(novos), "atualizados")


if __name__ == "__main__":
    main()
