"""Leitura mês a mês (data de saída) de cirurgia geral e obstetrícia. Só totais."""
import sys, collections, concurrent.futures as cf, ftplib, json, tempfile, time
sys.path.insert(0, "coletor")
import numpy as np
from internacoes_sih import ler, num, PARTO, PASTA
from datasus_dbc import decompress
SC, VIZ = b"2024691", [b"2087111", b"2081512", b"2083051"]
CES = [b"0411010026", b"0411010034", b"0411010042"]
def mes(am):
    a, m = am; nome = f"RDSP{a%100:02d}{m:02d}.dbc"; b = None
    for i in range(7):
        try:
            with tempfile.TemporaryDirectory() as t:
                f = ftplib.FTP("ftp.datasus.gov.br", timeout=120); f.login()
                with open(t + "/x.dbc", "wb") as o: f.retrbinary("RETR " + PASTA + nome, o.write)
                f.close(); decompress(t + "/x.dbc", t + "/x.dbf"); b = open(t + "/x.dbf", "rb").read()
            break
        except ftplib.error_perm: return am, None
        except Exception as e: time.sleep(8 * (i + 1))
    if b is None: return am, None
    c = ler(b); cn = c("CNES"); res = c("MUNIC_RES"); ident = np.char.strip(c("IDENT"))
    s = np.where((ident != b"5") & ((cn == SC) | np.isin(cn, VIZ) | (res == b"351340")))[0]
    g = lambda k: np.char.strip(c(k)[s])
    cols = [g(k) for k in ("CNES", "MUNIC_RES", "DT_SAIDA", "ESPEC", "PROC_REA", "COBRANCA", "DIAG_PRINC", "CAR_INT", "MORTE")]
    C = collections.Counter(); D = collections.Counter()
    for h, r, dt, e, p, cb, dg, ur, mo in zip(*cols):
        ym = dt[:6].decode(); h_ = "SC" if h == SC else "LOR" if h == b"2087111" else "GUA" if h == b"2081512" else "APA" if h == b"2083051" else "OUT"; tr = cb == b"31"
        def k(n):
            C[(h_, ym, n)] += 1
            if r == b"351340": C[(h_ + "_MOR", ym, n)] += 1
        if h_ != "OUT":
            k("n"); tr and k("transf")
            if int(e or 0) == 1: k("cir_leito"); tr and k("cir_leito_transf"); mo == b"1" and k("cir_leito_morte")
            if int(e or 0) == 2: k("obs"); tr and k("obs_transf")
            if p[:4] == b"0407": k("cir_digestivo"); (k("cir_digestivo_urg") if ur != b"01" else k("cir_digestivo_elet"))
            if p[:2] == b"04" and p[:4] != b"0411": k("cirurgias")
            for nm, cd in (("apendicite", b"K35"), ("vesicula", b"K80"), ("vesicula", b"K81"), ("hernia", b"K40"), ("hernia", b"K42"), ("obstrucao", b"K56")):
                if dg[:3] == cd: k(nm); tr and k(nm + "_transf")
        if p in PARTO:
            if h_ != "OUT": k("partos"); p in CES and k("cesareas")
            if r == b"351340": C[("MOR", ym, "partos")] += 1; h_ == "SC" and C.update([("MOR", ym, "partos_sc")])
        if h_ == "SC" and tr: D[(ym[:4], dg[:3].decode())] += 1
    return am, (C, D)
C, D, falta = collections.Counter(), collections.Counter(), []
with cf.ProcessPoolExecutor(6) as ex:
    for am, r in ex.map(mes, [(a, m) for a in range(2021, 2027) for m in range(1, 13) if (a, m) <= (2026, 11)]):
        if r is None: falta.append(am)
        else: C += r[0]; D += r[1]
print("FALTA", falta)
for nome, x in (("C", C), ("D", D)):
    l = ["|".join(k) + "=" + str(v) for k, v in sorted(x.items()) if nome == "C" or v > 2]
    for j in range(0, len(l), 40): print("DADO" + nome + " " + ";".join(l[j:j + 40]), flush=True)
