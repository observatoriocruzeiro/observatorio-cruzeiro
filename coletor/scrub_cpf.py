"""Remove CPF de nomes de MEI (ex.: 'FULANO DE TAL 12345678900') em todos os JSON de uma pasta.

O nome empresarial do MEI traz o CPF do titular; o Observatório não publica CPF (LGPD).
Uso: python3 coletor/scrub_cpf.py [pasta ...]  (padrão: dados)
"""
import re
import sys
from pathlib import Path

PADRAO = re.compile(r"(?<=[A-Za-zÀ-ÿ.]) \d{11}\b")


def limpar(pasta):
    total = 0
    for f in Path(pasta).rglob("*.json"):
        t = f.read_text(encoding="utf-8")
        novo, n = PADRAO.subn("", t)
        if n:
            f.write_text(novo, encoding="utf-8")
            total += n
            print(f"{f}: {n}")
    return total


if __name__ == "__main__":
    print("CPFs removidos:", sum(limpar(p) for p in (sys.argv[1:] or ["dados"])))
