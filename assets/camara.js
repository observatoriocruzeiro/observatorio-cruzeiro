(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function curto(v) { v = v || 0; return Math.abs(v) >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : Math.abs(v) >= 1e3 ? 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl.format(v); }
  function sem(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function cap(t) { t = String(t || ''); return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Da|Do|Dos|Das|E) /g, function (m) { return m.toLowerCase(); }).replace(/\b(Ltda|Me|Epp|Eireli|S\/a|Uvesp|Cie)\b/gi, function (m) { return m.toUpperCase(); }) : t; }

  var CORES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2'], CINZA = '#b8b8b0';
  function pizza(itens, n, fmt) {
    var top = itens.slice(0, n), resto = itens.slice(n).reduce(function (t, x) { return t + x.v; }, 0);
    if (resto > 0) top = top.concat([{ nome: 'Outros', v: resto, outros: true }]);
    var tot = top.reduce(function (t, x) { return t + Math.max(0, x.v); }, 0) || 1, a0 = -Math.PI / 2, R = 70, r = 44, c = 80;
    var arcos = top.map(function (x, i) {
      var f = Math.max(0, x.v) / tot, a1 = a0 + f * 2 * Math.PI, big = f > 0.5 ? 1 : 0;
      var p = function (ang, rad) { return (c + rad * Math.cos(ang)).toFixed(2) + ' ' + (c + rad * Math.sin(ang)).toFixed(2); };
      var d = f >= 0.9999 ? 'M ' + p(-Math.PI / 2, R) + ' A ' + R + ' ' + R + ' 0 1 1 ' + p(Math.PI * 1.5 - 0.0001, R) + ' L ' + p(Math.PI * 1.5 - 0.0001, r) + ' A ' + r + ' ' + r + ' 0 1 0 ' + p(-Math.PI / 2, r) + ' Z'
        : 'M ' + p(a0, R) + ' A ' + R + ' ' + R + ' 0 ' + big + ' 1 ' + p(a1, R) + ' L ' + p(a1, r) + ' A ' + r + ' ' + r + ' 0 ' + big + ' 0 ' + p(a0, r) + ' Z';
      var cor = x.outros ? CINZA : x.corf || CORES[i % CORES.length];
      a0 = a1; x.cor = cor; x.pct = Math.round(f * 100);
      return '<path d="' + d + '" fill="' + cor + '" stroke="#fff" stroke-width="2"><title>' + esc(x.nome) + ': ' + fmt(x.v) + ' (' + x.pct + '%)</title></path>';
    }).join('');
    return '<div class="pz"><svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="Gráfico de pizza">' + arcos + '</svg><ul class="pz-leg">' +
      top.map(function (x) { return '<li><i style="background:' + x.cor + '"></i><span>' + esc(cap(x.nome)) + '</span><b>' + x.pct + '%</b></li>'; }).join('') + '</ul></div>';
  }
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var D = {}, ANOS = [], ANO = null, MOSTRA = 40, ABERTO = false;

  function barraLista(itens, n) {
    var mx = itens.length ? itens[0].empenhado : 1;
    var top = itens.slice(0, n), resto = itens.slice(n).reduce(function (t, x) { return t + x.empenhado; }, 0);
    return '<ul class="cm-barras">' + top.map(function (x) {
      return '<li><div class="cm-bl"><span>' + esc(cap(x.nome)) + '</span><b>' + curto(x.empenhado) + '</b></div><i style="width:' + Math.max(1, x.empenhado / mx * 100).toFixed(1) + '%"></i></li>';
    }).join('') + (resto > 1 ? '<li class="cm-resto"><div class="cm-bl"><span>Outros</span><b>' + curto(resto) + '</b></div></li>' : '') + '</ul>';
  }

  function linha(e) {
    return '<tr><td class="nw">' + esc(e.data) + '</td><td class="nw">' + esc(e.nr) + '</td><td><b>' + esc(cap(e.credor)) + '</b>' +
      (e.historico ? '<br><small>' + esc(e.historico.length > 260 ? e.historico.slice(0, 260) + '…' : e.historico) + '</small>' : '') +
      '<br><small class="nota-mini">' + esc(e.elemento) + (e.modalidade && !/outros/i.test(e.modalidade) ? ' · ' + esc(e.modalidade) : '') + '</small></td>' +
      '<td class="r nw">' + brl.format(e.empenhado) + '</td><td class="r nw">' + (e.pago ? brl.format(e.pago) : '<small>não pago</small>') + '</td></tr>';
  }

  function kpis(d) {
    var ate = d.ate_mes < 12 ? ' (até ' + MES[d.ate_mes - 1] + ')' : '';
    var t = d.total, f = d.folha || { empenhado: 0 }, outros = t.empenhado - f.empenhado;
    var pct = t.empenhado ? Math.round(f.empenhado / t.empenhado * 100) : 0;
    $('#cm-kpis').innerHTML =
      '<div class="kpi"><b>' + curto(t.empenhado) + '</b><span>empenhado' + ate + '</span><small>reservado no orçamento da Câmara em ' + d.ano + '</small></div>' +
      '<div class="kpi"><b>' + curto(t.pago) + '</b><span>pago' + ate + '</span><small>inclui contas de anos anteriores pagas neste ano</small></div>' +
      '<div class="kpi"><b>' + curto(f.empenhado) + '</b><span>pessoal e encargos</span><small>' + pct + '% do empenhado: salários, subsídios dos vereadores, INSS e benefícios</small></div>' +
      '<div class="kpi"><b>' + curto(outros) + '</b><span>compras e serviços</span><small>' + d.empenhos.length + ' empenhos' + (d.pessoa_fisica ? ', dos quais ' + d.pessoa_fisica.empenhos + ' a pessoas físicas' : '') + '</small></div>';
  }

  function meses(d) {
    var M = d.meses || [], mx = Math.max.apply(null, M.map(function (m) { return Math.max(m.empenhado, m.pago); }).concat([1]));
    $('#cm-meses').innerHTML = '<div class="barras-saae">' + M.map(function (m, i) {
      return '<div class="bs-lin"><span class="bs-rot"><b>' + MES[i] + '</b></span><span class="bs-bar"><span style="width:' + (100 * Math.max(0, m.empenhado) / mx).toFixed(1) + '%;background:#237A16"></span></span><span class="bs-val">' + curto(m.empenhado) + ' empenhados · ' + curto(m.pago) + ' pagos</span></div>';
    }).join('') + '</div><p class="nota-mini">Janeiro costuma ser alto porque contratos do ano inteiro são empenhados no começo do ano.</p>';
  }

  function lista() {
    var d = D[ANO]; if (!d) return;
    var q = sem($('#cm-busca').value).trim();
    var L = d.empenhos.slice().reverse().filter(function (e) { return !q || sem(e.credor + ' ' + e.historico + ' ' + e.nr + ' ' + e.elemento).indexOf(q) >= 0; });
    var mostra = ABERTO || q;
    $('#cm-tab').hidden = !mostra; $('#cm-todos').hidden = !!mostra;
    $('#cm-todos').textContent = 'Ver todos os ' + d.empenhos.length + ' empenhos de ' + ANO;
    if (!mostra) { $('#cm-qtd').textContent = d.empenhos.length + ' empenhos · ' + brl.format(d.empenhos.reduce(function (t, e) { return t + e.empenhado; }, 0)) + ' empenhados'; $('#cm-mais').hidden = true; return; }
    $('#cm-qtd').textContent = L.length + (L.length === 1 ? ' empenho' : ' empenhos') + ' · ' + brl.format(L.reduce(function (t, e) { return t + e.empenhado; }, 0)) + ' empenhados';
    $('#cm-tab tbody').innerHTML = L.slice(0, MOSTRA).map(linha).join('');
    var b = $('#cm-mais'); b.hidden = L.length <= MOSTRA; b.textContent = 'Ver mais (' + (L.length - MOSTRA) + ' restantes)';
  }


  var CTR = {}, LIC = {};
  function dt(d) { d = String(d || ''); return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : d; }
  function modal(d) {
    var m = {};
    d.empenhos.forEach(function (e) {
      var k = e.modalidade && !/outros|n[aã]o aplic/i.test(e.modalidade) ? e.modalidade : 'Sem modalidade informada';
      k = k.replace(/^Inexig[ií]vel$/i, 'Inexigibilidade').replace(/^Dispensa de licita[cç][aã]o$/i, 'Dispensa de licitação');
      m[k] = (m[k] || 0) + e.empenhado;
    });
    var L = Object.keys(m).map(function (k) { return { nome: k, empenhado: m[k] }; }).sort(function (a, b) { return b.empenhado - a.empenhado; });
    var tot = L.reduce(function (t, x) { return t + x.empenhado; }, 0) || 1;
    $('#cm-modal-pizza').innerHTML = pizza(L.map(function (x) { return { nome: x.nome, v: x.empenhado }; }), 5, curto);
    $('#cm-modal').innerHTML = '<ul class="cm-barras">' + L.map(function (x) {
      return '<li><div class="cm-bl"><span>' + esc(x.nome) + '</span><b>' + curto(x.empenhado) + ' · ' + Math.round(x.empenhado / tot * 100) + '%</b></div><i style="width:' + Math.max(1, x.empenhado / L[0].empenhado * 100).toFixed(1) + '%"></i></li>';
    }).join('') + '</ul><p class="nota-mini">"Sem modalidade informada" inclui adiantamentos, tarifas, contas de consumo e outras despesas que não passam por contratação.</p>';
  }
  function contratos(a) {
    var c = CTR[a];
    if (!c) { $('#cm-ctr-kpis').innerHTML = ''; $('#cm-ctr').innerHTML = '<p class="nota-mini">Carregando…</p>'; return; }
    var L = c.contratos.slice().sort(function (x, y) { return String(y.assinatura).localeCompare(String(x.assinatura)); });
    var tot = L.reduce(function (t, x) { return t + (x.valor_total || 0); }, 0), sem = L.filter(function (x) { return x.sem_licitacao; });
    $('#cm-ctr-kpis').innerHTML = '<div class="kpi"><b>' + L.length + '</b><span>contratos</span><small>' + curto(tot) + ' no total, com aditivos</small></div>' +
      '<div class="kpi"><b>' + sem.length + '</b><span>sem licitação</span><small>dispensa ou inexigibilidade · ' + curto(sem.reduce(function (t, x) { return t + (x.valor_total || 0); }, 0)) + '</small></div>';
    $('#cm-ctr').innerHTML = L.length ? L.map(function (x) {
      var aj = (x.ajustes || []).length ? '<p class="nota-mini">' + x.ajustes.length + (x.ajustes.length > 1 ? ' aditivos' : ' aditivo') + ': ' + x.ajustes.map(function (j) { return esc(j.tipo || 'ajuste') + (j.data ? ' em ' + esc(dt(j.data)) : '') + (j.valor ? ' (' + brl.format(j.valor) + ')' : ''); }).join('; ') + '</p>' : '';
      return '<details class="contrato"><summary><div class="c-topo"><span class="c-num">Contrato ' + esc(x.numero) + '</span><span class="selo' + (x.sem_licitacao ? ' selo-sem' : '') + '">' + esc((x.modalidade || '').replace(/\s*-\s*[\d\s\/]+$/, '')) + '</span></div>' +
        '<div class="c-linha"><div class="c-quem"><strong>' + esc(cap(x.contratado)) + '</strong><small>' + esc(x.objeto.length > 180 ? x.objeto.slice(0, 180) + '…' : x.objeto) + '</small></div>' +
        '<div class="c-valor"><b>' + brl.format(x.valor_total || 0) + '</b><small>assinado em ' + esc(dt(x.assinatura)) + '</small></div></div></summary>' +
        '<div class="c-corpo"><p>' + esc(x.objeto) + '</p><p class="nota-mini">Vigência: ' + esc(dt(x.inicio)) + ' a ' + esc(dt(x.fim)) + ' · Processo ' + esc(x.processo || '—') + ' · ' + esc(x.modalidade || '') + ' · Situação: ' + esc(x.situacao || '—') + (x.cnpj ? ' · CNPJ ' + esc(x.cnpj) : '') + '</p>' + aj +
        (x.pdf ? '<p><a href="' + esc(x.pdf) + '" rel="noopener" target="_blank">📄 Ver o contrato (PDF)</a></p>' : '') + '</div></details>';
    }).join('') : '<p class="nota-mini">Nenhum contrato publicado neste ano.</p>';
  }
  function licit(a) {
    var c = LIC[a];
    if (!c) { $('#cm-lic').innerHTML = '<p class="nota-mini">Carregando…</p>'; return; }
    var L = c.licitacoes;
    $('#cm-lic').innerHTML = L.length ? L.map(function (x) {
      var venc = (x.vencedores || []).map(function (v) { return esc(cap(v.nome)) + ' (' + brl.format(v.valor) + ')'; }).join('; ');
      var docs = (x.anexos || []).map(function (d) { return '<li><a href="' + esc(d.url) + '" rel="noopener" target="_blank">' + esc(d.nome) + '</a>' + (d.data ? ' <small>' + esc(dt(d.data)) + '</small>' : '') + '</li>'; }).join('');
      return '<details class="contrato"><summary><div class="c-topo"><span class="c-num">' + esc(x.modalidade) + ' ' + esc(x.edital || '') + '</span><span class="selo">' + esc(x.situacao) + '</span></div>' +
        '<div class="c-linha"><div class="c-quem"><strong>' + esc(x.objeto.length > 200 ? x.objeto.slice(0, 200) + '…' : x.objeto) + '</strong><small>Processo ' + esc(x.processo) + (x.datas && x.datas.homologacao ? ' · homologada em ' + esc(dt(x.datas.homologacao)) : '') + '</small></div>' +
        '<div class="c-valor"><b>' + brl.format(x.valor_homologado || x.valor_estimado || 0) + '</b><small>' + (x.valor_homologado ? 'homologado' : 'estimado') + '</small></div></div></summary>' +
        '<div class="c-corpo"><p>' + esc(x.objeto) + '</p>' + (venc ? '<p><b>Vencedores:</b> ' + venc + '</p>' : '') +
        ((x.contratos || []).length ? '<p><b>Contrato:</b> ' + x.contratos.map(function (k) { return esc(k.numero) + ' com ' + esc(cap(k.contratado)); }).join('; ') + '</p>' : '') +
        (docs ? '<h4>Documentos (' + x.anexos.length + ')</h4><ul class="docs">' + docs + '</ul>' : '') + '</div></details>';
    }).join('') : '<p class="nota-mini">Nenhuma licitação publicada pela Câmara neste ano. Contratações por dispensa e inexigibilidade aparecem em Contratos.</p>';
  }
  function extras(a) {
    contratos(a); licit(a);
    if (!CTR[a]) fetch('dados/camara-contratos-' + a + '.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { contratos: [] }; }).catch(function () { return { contratos: [] }; }).then(function (d) { CTR[a] = d; if (ANO === a) contratos(a); });
    if (!LIC[a]) fetch('dados/camara-licitacoes-' + a + '.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { licitacoes: [] }; }).catch(function () { return { licitacoes: [] }; }).then(function (d) { LIC[a] = d; if (ANO === a) licit(a); });
  }

  function pessoal(P, d) {
    var R = P.retrato; if (!R) return;
    var NOME = { agentes: 'Vereadores (agentes políticos)', comissionados: 'Comissionados', efetivos: 'Concursados (efetivos)', aposentados: 'Aposentados', outros: 'Outros' };
    var comp = R.competencia.split('-'), mesN = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][+comp[1] - 1];
    var rs = R.resumo, ks = Object.keys(rs).sort(function (a, b) { return rs[b].custo - rs[a].custo; });
    var qt = ks.reduce(function (t, k) { return t + rs[k].qtd; }, 0), ct = ks.reduce(function (t, k) { return t + rs[k].custo; }, 0);
    var di = d ? d.elementos.filter(function (e) { return /di[aá]rias/i.test(e.nome); }).reduce(function (t, e) { return t + e.empenhado; }, 0) : 0;
    $('#cm-pes-sub').innerHTML = 'Em ' + mesN + ' de ' + comp[0] + ', a Câmara pagou <b>' + qt + ' pessoas</b>, num total de <b>' + curto(ct) + '</b> no mês: ' +
      ks.map(function (k) { return rs[k].qtd + ' ' + NOME[k].toLowerCase(); }).join(', ') + '.' + (d ? ' Diárias em ' + d.ano + ': ' + curto(di) + '.' : '');
    $('#cm-pes-pizza').innerHTML = pizza(ks.map(function (k) { return { nome: NOME[k] + ' (' + rs[k].qtd + ')', v: rs[k].custo }; }), 5, curto) + '<p class="nota-mini">Fatia = parte do custo da folha no mês.</p>';
    var porAno = {};
    P.serie.forEach(function (s) { var a = s.competencia.slice(0, 4), m = +s.competencia.slice(5); if (!porAno[a] || m <= 6 || +porAno[a].competencia.slice(5) < 6) porAno[a] = porAno[a] && +porAno[a].competencia.slice(5) === 6 ? porAno[a] : s; });
    var anos = Object.keys(porAno).sort(), mx = Math.max.apply(null, anos.map(function (a) { var s = porAno[a]; return Object.keys(NOME).reduce(function (t, k) { return t + ((s[k] || {}).qtd || 0); }, 0); }));
    $('#cm-pes-serie').innerHTML = '<div class="barras-saae">' + anos.slice().reverse().map(function (a) {
      var s = porAno[a], q = function (k) { return (s[k] || {}).qtd || 0; }, tot = q('agentes') + q('comissionados') + q('efetivos') + q('aposentados');
      return '<div class="bs-lin"><span class="bs-rot"><b>' + a + '</b> <small>' + s.competencia.slice(5) + '/' + a.slice(2) + '</small></span><span class="bs-bar"><span style="width:' + (100 * tot / mx).toFixed(1) + '%;background:#237A16"></span></span><span class="bs-val">' + tot + ' pessoas</span></div><div class="bs-sub nota-mini">' + q('agentes') + ' vereadores · ' + q('comissionados') + ' comissionados · ' + q('efetivos') + ' concursados · ' + q('aposentados') + ' aposentados</div>';
    }).join('') + '</div><p class="nota-mini">Junho de cada ano (ou o último mês disponível), para evitar meses de troca de mandato. Inclui aposentados pagos pela Câmara.</p>';
    $('#cm-pes-tab tbody').innerHTML = R.linhas.map(function (l) {
      return '<tr><td>' + esc(l.cargo) + '</td><td>' + esc(NOME[l.tipo] || l.tipo) + '</td><td class="r">' + l.qtd + '</td><td class="r nw">' + (l.min === l.max ? brl.format(l.min) : brl.format(l.min) + ' a ' + brl.format(l.max)) + '</td><td class="r nw">' + brl.format(l.total) + '</td></tr>';
    }).join('');
    $('#cm-pes-nota').textContent = 'Fonte: Portal da Transparência do município, remunerações da Câmara Municipal, ' + mesN + ' de ' + comp[0] + '. Remuneração bruta do mês, que pode incluir 13º, férias e outros valores eventuais. Sem nomes.';
  }

  function estag(a, d) {
    var L = (d.empenhos || []).filter(function (e) { return /INTEGRA[CÇ][AÃ]O EMPRESA ESCOLA/i.test(e.credor); });
    var emp = L.reduce(function (s, e) { return s + (e.empenhado || 0); }, 0), pago = L.reduce(function (s, e) { return s + (e.pago || 0); }, 0);
    $('#cm-estag-txt').innerHTML = '<p>Os estagiários <b>não aparecem</b> na lista de remunerações da Câmara: eles recebem bolsa por meio do CIEE (Centro de Integração Empresa-Escola), contratado pela Câmara. Por isso não sabemos, pelos dados públicos, <b>quantos são</b> nem em que setores ficam.</p>' +
      '<p>O que está publicado é o contrato: <b>nº 004/2025</b>, com dispensa de licitação (processo 12/2025), assinado em 13/05/2025. O valor é de R$ 176.799,36 por 12 meses, cerca de R$ 14,7 mil por mês, e foi prorrogado até 12/05/2027 (total de R$ 354.183,36). ' +
      (L.length ? 'Em ' + a + ', a Câmara empenhou <b>' + curto(emp) + '</b> para o CIEE e pagou ' + curto(pago) + '.' : 'Não há empenho ao CIEE nos dados de ' + a + ' até agora.') + '</p>' +
      '<p>Pago ao CIEE, ano a ano: ' + ANOS.slice().sort().map(function (y) { var t = (D[y].empenhos || []).filter(function (e) { return /INTEGRA[CÇ][AÃ]O EMPRESA ESCOLA/i.test(e.credor); }).reduce(function (s, e) { return s + (e.pago || 0); }, 0); return y + ': ' + curto(t); }).join(' · ') + (D[ANOS.slice().sort().pop()].ate_mes < 12 ? ' (último ano até ' + MES[D[ANOS.slice().sort().pop()].ate_mes - 1] + ')' : '') + '.</p>' +
      '<p class="nota-mini">Em 2025 a Câmara também aderiu por seis meses ao programa estadual Estágio SP, para estudantes do ensino médio (R$ 5.400). O número de estagiários pode ser pedido à Câmara pela Lei de Acesso à Informação.</p>';
  }
  function mostrar(a) {
    ANO = a; var d = D[a]; if (!d) return;
    document.querySelectorAll('[data-ano]').forEach(function (el) { el.textContent = a; });
    $('#atualizado').textContent = 'Dados do TCE-SP até ' + MES[d.ate_mes - 1] + ' de ' + a + '.';
    kpis(d);
    $('#cm-el-pizza').innerHTML = pizza(d.elementos.map(function (x) { return { nome: x.nome, v: x.empenhado }; }), 5, curto);
    $('#cm-elementos').innerHTML = barraLista(d.elementos, 12);
    $('#cm-forn').innerHTML = barraLista(d.fornecedores, 12) + '<p class="nota-mini">Não inclui salários. ' + (d.pessoa_fisica ? 'Além das empresas, a Câmara pagou ' + curto(d.pessoa_fisica.empenhado) + ' a pessoas físicas (palestrantes, autônomos, reembolsos), em ' + d.pessoa_fisica.empenhos + ' empenhos; pela LGPD, elas não aparecem pelo nome.' : '') + '</p>';
    meses(d); modal(d); extras(a); emiPizza(); estag(a, d);
    if (window._PES) pessoal(window._PES, d);
    MOSTRA = 40; lista();
  }

  function vereadores(v) {
    function tel(t) { var n = t.replace(/\D/g, ''); return '<a href="tel:+55' + n + '">' + esc(t) + '</a>' + (n.length === 11 && n[2] === '9' ? ' · <a href="https://wa.me/55' + n + '" rel="noopener" target="_blank">WhatsApp</a>' : ''); }
    $('#cm-ver').innerHTML = v.vereadores.map(function (x) {
      var rede = x.rede ? '<li><a href="' + esc(x.rede) + '" rel="noopener" target="_blank">' + esc(x.rede.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) + '</a></li>' : '';
      return '<div class="ver-card"><div class="ver-topo"><strong>' + esc(x.nome) + '</strong><span class="selo">' + esc(x.partido) + '</span></div>' +
        '<small class="ver-nome">' + esc(x.completo) + (x.mesa ? ' · <b>' + esc(x.mesa) + '</b>' : '') + '</small>' +
        '<ul class="ver-cont">' + (x.email ? '<li><a href="mailto:' + esc(x.email) + '">' + esc(x.email) + '</a></li>' : '') +
        (x.celular ? '<li>' + tel(x.celular) + '</li>' : '') + rede +
        (!x.email && !x.celular ? '<li class="nota-mini">Sem contato próprio publicado. Use os canais da Câmara.</li>' : '') +
        '<li><a href="' + esc(x.pagina) + '" rel="noopener" target="_blank" class="nota-mini">Página na Câmara →</a></li></ul></div>';
    }).join('');
    var c = v.camara;
    $('#cm-ver-geral').innerHTML = '<h3 class="h3-painel">Canais gerais da Câmara</h3><p>Telefone ' + tel(c.telefone) + ' · <a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a><br>' + esc(c.endereco) + ' · atendimento das ' + esc(c.horario) + '<br><a href="' + esc(c.site) + '" rel="noopener" target="_blank">Site da Câmara</a></p><p class="nota-mini">Contatos conferidos em ' + v.atualizado.split('-').reverse().join('/') + '.</p>';
  }


  var SES = [], SMOSTRA = 10;
  function sessoes() {
    var q = sem($('#ses-busca').value).trim();
    var L = SES.filter(function (x) { return !q || sem(x.titulo + ' ' + x.resumo).indexOf(q) >= 0; });
    $('#ses-lista').innerHTML = L.slice(0, SMOSTRA).map(function (x) {
      return '<details class="contrato"><summary><div class="c-topo"><span class="c-num">' + esc(dt(x.data)) + '</span></div><div class="c-linha"><div class="c-quem"><strong>' + esc(x.titulo) + '</strong>' + (x.resumo ? '<small>' + esc(x.resumo.slice(0, 160)) + (x.resumo.length > 160 ? '…' : '') + '</small>' : '') + '</div></div></summary>' +
        '<div class="c-corpo">' + (x.resumo ? '<p>' + esc(x.resumo) + '</p>' : '') + '<p><a href="' + esc(x.url) + '" rel="noopener" target="_blank">Ler no site da Câmara →</a>' +
        (x.pdfs || []).map(function (u) { return ' · <a href="' + esc(u) + '" rel="noopener" target="_blank">📄 ' + esc(decodeURIComponent(u.split('/').pop())) + '</a>'; }).join('') + '</p></div></details>';
    }).join('') || '<p class="nota-mini">Nenhuma sessão encontrada.</p>';
    var b = $('#ses-mais'); b.hidden = L.length <= SMOSTRA; b.textContent = 'Ver mais sessões (' + (L.length - SMOSTRA) + ')';
  }
  fetch('dados/camara-sessoes.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    SES = d.sessoes || []; sessoes();
    $('#ses-busca').oninput = function () { SMOSTRA = 10; sessoes(); };
    $('#ses-mais').onclick = function () { SMOSTRA += 20; sessoes(); };
  }).catch(function () {});

  var EMI = null;
  function emiPizza() {
    if (!EMI || !ANO) return;
    var a = String(ANO), m = {}, tot = 0;
    EMI.forEach(function (e) { if (String(e.exercicio || e.ano) !== a) return; var k = e.area || 'Não informado'; m[k] = (m[k] || 0) + (e.indicado || 0); tot += e.indicado || 0; });
    var L = Object.keys(m).map(function (k) { return { nome: k, v: m[k] }; }).sort(function (x, y) { return y.v - x.v; });
    if (!L.length) { $('#cm-emi-pizza').innerHTML = '<p class="nota-mini">Não há emendas municipais registradas no portal para o orçamento de ' + a + '.</p>'; return; }
    var saude = (m['Saúde'] || 0) / (tot || 1) * 100;
    $('#cm-emi-pizza').innerHTML = pizza(L, 5, curto) + '<p class="nota-mini">Valor indicado por área. Saúde: ' + curto(m['Saúde'] || 0) + ', ' + saude.toFixed(0).replace('.', ',') + '% do total de ' + curto(tot) + '. A regra de metade para a saúde citada ao lado é a da Lei Orgânica promulgada em outubro de 2026; orçamentos anteriores seguiam a Lei Orgânica anterior.</p>';
  }
  fetch('dados/emendas-portal.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    var por = {};
    EMI = (d.emendas || []).filter(function (e) { return e.esfera === 'municipal'; });
    EMI.forEach(function (e) { var a = e.exercicio || e.ano; var x = por[a] = por[a] || { n: 0, ind: 0, pago: 0 }; x.n++; x.ind += e.indicado || 0; x.pago += e.pago || 0; });
    var anos = Object.keys(por).sort().reverse().slice(0, 2);
    $('#cm-emi').innerHTML = anos.map(function (a) { var x = por[a]; return '<div class="kpi"><b>' + curto(x.ind) + '</b><span>no orçamento de ' + a + '</span><small>indicadas em ' + (a - 1) + ' · ' + x.n + ' emendas · ' + curto(x.pago) + ' pagos até agora</small></div>'; }).join('');
    emiPizza();
  }).catch(function () {});
  fetch('dados/camara-pessoal.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (p) { window._PES = p; pessoal(p, D[ANO]); }).catch(function () {});
  fetch('dados/vereadores.json?' + Date.now()).then(function (r) { return r.json(); }).then(vereadores).catch(function () {});
  fetch('dados/camara-anos.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (x) {
    ANOS = x.anos;
    return Promise.all(ANOS.map(function (a) { return fetch('dados/camara-' + a + '.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) { D[a] = d; }); }));
  }).then(function () {
    var sel = $('#sel-ano');
    sel.innerHTML = ANOS.slice().reverse().map(function (a) { return '<option value="' + a + '">' + a + '</option>'; }).join('');
    var h = +(new URLSearchParams(location.search).get('ano'));
    if (D[h]) sel.value = h;
    sel.onchange = function () { mostrar(+sel.value); };
    $('#cm-busca').oninput = function () { MOSTRA = 40; lista(); };
    $('#cm-mais').onclick = function () { MOSTRA += 80; lista(); };
    $('#cm-todos').onclick = function () { ABERTO = true; lista(); };
    mostrar(+sel.value);
  }).catch(function (e) { console.error(e); });

  // ===== Atividade legislativa (Sem Papel) =====
  var AT = null, RIM = 20;
  var SP = 'https://cruzeiro.camarasempapel.com.br';
  function spLink(x, tipo) { return SP + '/spl/processo.aspx?id=' + x.id + '&tipo=' + tipo + '&ano_proposicao=' + x.ano; }
  function spDoc(id) { return SP + '/Sistema/Protocolo/Processo2/Digital.aspx?id=' + id; }
  function autores(au) { return au.map(function (a) { return esc(AT.autores[a] || ''); }).join(', '); }
  function cx(t) { return esc(cap(t)); }
  function atividade() {
    var lg = $('#at-leg').value; if (lg !== '2025-2028') { antiga(lg); return; }
    $('#cj').hidden = false; $('#tm-box').hidden = false; $('#tm-ri-box').hidden = false; $('#tm-nd').textContent = ''; $('#at-aviso').innerHTML = ''; $('#at-clique').hidden = false;
    var sel = $('#at-ano').value, anos = sel === 'ambos' ? ['2025', '2026'] : [sel];
    $('#at-ano-rot').textContent = sel === 'ambos' ? '2025 e 2026' : sel;
    var V = [];
    for (var a = 0; a <= 13; a++) {
      var c = AT.contagem[a]; if (!c) continue;
      var t = { a: a, IND: 0, REQ: 0, RI: 0, RIr: 0, PL: 0, PLa: 0, PDL: 0, PES: 0, APL: 0, TIT: 0, PDO: 0 };
      anos.forEach(function (y) { var o = c[y] || {}; for (var k in t) if (k !== 'a') t[k] += o[k] || 0; });
      if (t.IND + t.REQ + t.RI + t.PL + t.PDL + t.PES) V.push(t);
    }
    V.sort(function (x, y) { return (y.PL + y.RI + y.IND) - (x.PL + x.RI + x.IND); });
    var h = '<thead><tr><th>Vereador</th><th>Indicações</th><th>Requerimentos de informação</th><th>Projetos de lei <small>(aprovados)</small></th><th>Leis publicadas</th><th>Outros decretos legislativos</th><th>Títulos de cidadão <small>(concedidos)</small></th><th>Votos de aplauso <small>(e congratulação)</small></th><th>Votos de pesar</th></tr></thead><tbody>';
    h += V.map(function (t) {
      return '<tr><th><button type="button" class="link-btn" data-at="' + t.a + '">' + esc(AT.autores[t.a]) + '</button>' + (t.a === 13 ? ' <small>(até 2025)</small>' : '') + '</th><td>' + t.IND + '</td><td>' + t.RI + (t.RI ? ' <small>(' + t.RIr + ' com resposta)</small>' : '') + '</td><td>' + t.PL + (t.PL ? ' <small>(' + t.PLa + ')</small>' : '') + '</td><td>' + (LEG ? anos.reduce(function (z, y) { return z + ((LEG.leis_atual[t.a] || [])[y - 2025] || 0); }, 0) : '') + '</td><td>' + t.PDO + '</td><td>' + t.TIT + '</td><td>' + t.APL + '</td><td>' + t.PES + '</td></tr>';
    }).join('') + '</tbody>';
    $('#at-tab').innerHTML = h;
    $('#at-tab').querySelectorAll('[data-at]').forEach(function (b) { b.onclick = function () { detalhe(+b.dataset.at, anos); }; });
    $('#at-det').innerHTML = '';
    var tv = $('#tm-quem'), era = tv.value;
    tv.innerHTML = '<option value="T">Todos os vereadores</option>' + V.slice().sort(function (x, y) { return AT.autores[x.a].localeCompare(AT.autores[y.a]); }).map(function (t) { return '<option value="' + t.a + '">' + esc(AT.autores[t.a]) + '</option>'; }).join('');
    if (era && tv.querySelector('option[value="' + era + '"]')) tv.value = era;
    temas(); conjunto(anos);
  }
  // ===== Legislaturas anteriores =====
  var LEG = null, ND = '<span class="nd" title="Não disponibilizado pela Câmara">não disp.</span>';
  function desde(k) { return k === 'PES' ? 2005 : /IND|PL|RI|APL/.test(k) ? 2023 : 0; }
  function anosLeg(id) { var a = id.split('-').map(Number), o = []; for (var y = a[0]; y <= a[1]; y++) o.push(y); return o; }
  function optAnos() {
    var id = $('#at-leg').value, e = $('#at-ano');
    e.innerHTML = id === '2025-2028' ? '<option value="2026">2026</option><option value="2025">2025</option><option value="ambos">Toda a legislatura (2025 e 2026)</option>'
      : '<option value="leg">Toda a legislatura</option>' + anosLeg(id).reverse().map(function (y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
    $('#tm-quem').innerHTML = '';
  }
  function antiga(id) {
    var L = LEG.legs.filter(function (x) { return x.id === id; })[0].v, tds = anosLeg(id), sel = $('#at-ano').value, an = sel === 'leg' ? tds : [+sel];
    $('#at-ano-rot').textContent = sel === 'leg' ? id.replace('-', ' a ') : sel; $('#at-clique').hidden = true; $('#at-det').innerHTML = '';
    var cs = [['IND', 'Indicações'], ['RI', 'Requerimentos de informação'], ['PL', 'Projetos de lei'], ['LEI', 'Leis publicadas'], ['DEC', 'Outros decretos legislativos <small>(publicados)</small>'], ['TIT', 'Títulos de cidadão <small>(concedidos)</small>'], ['APL', 'Votos de aplauso <small>(e congratulação)</small>'], ['PES', 'Votos de pesar']];
    var parcial = {}; cs.forEach(function (c) { var n = an.filter(function (y) { return y >= desde(c[0]); }).length; parcial[c[0]] = !n ? 'nd' : n < an.length || (desde(c[0]) === 2023 && an.indexOf(2023) >= 0) ? '*' : ''; });
    cs = cs.filter(function (c) { return parcial[c[0]] !== 'nd'; }).concat(cs.filter(function (c) { return parcial[c[0]] === 'nd'; }));
    function som(n, k) { return an.reduce(function (t, y) { return t + (((L[n][k] || [])[y - tds[0]]) || 0); }, 0); }
    var N = Object.keys(L).map(function (n) { var o = { n: n, t: 0 }; cs.forEach(function (c) { o[c[0]] = som(n, c[0]); o.t += o[c[0]]; }); o.RIr = som(n, 'RIr'); o.o = o.IND + o.RI + o.PL; return o; }).filter(function (o) { return o.t; });
    N.sort(function (a, b) { return (b.o - a.o) || (b.LEI - a.LEI) || (b.t - a.t) || a.n.localeCompare(b.n); });
    $('#at-tab').innerHTML = '<thead><tr><th>Vereador</th>' + cs.map(function (c) { return '<th>' + c[1] + (parcial[c[0]] === '*' ? ' *' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' + N.map(function (o) {
      return '<tr><th class="nv">' + esc(o.n) + '</th>' + cs.map(function (c) { return '<td>' + (parcial[c[0]] === 'nd' ? ND : o[c[0]] + (c[0] === 'RI' && o.RIr ? ' <small>(' + o.RIr + ' com resposta)</small>' : '')) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody>';
    var av = [];
    if (parcial.IND === 'nd') av.push('<b>Não disp.</b> = não disponibilizado. O sistema da Câmara não traz indicações, requerimentos, projetos de lei e votos de aplauso anteriores a outubro de 2023' + (parcial.PES === 'nd' ? ', nem votos de pesar anteriores a 2005' : '') + '. Não dá para contar: <b>não significa zero</b>.');
    else if (parcial.IND === '*') av.push('<b>* Período incompleto.</b> Indicações, requerimentos, projetos de lei e votos de aplauso só aparecem no sistema da Câmara a partir de outubro e novembro de 2023. Não compare com um ano inteiro.');
    if (an.indexOf(2023) >= 0) av.push('Em 2023, 67 documentos foram registrados em nome de uma servidora que fazia o protocolo, entre respostas da Prefeitura, pedidos de terceiros e projetos. Como o vereador autor não consta no campo oficial, eles não entram na contagem. As respostas aos requerimentos de 2023 também não puderam ser ligadas às perguntas.');
    if (an.indexOf(2005) >= 0) av.push('Votos de pesar de 2005: só 2 no sistema, o que indica que o registro estava no começo.');
    if (an.indexOf(2014) >= 0) av.push('Um dos 21 decretos legislativos de 2014 não abriu no site da Câmara e ficou fora da conta.');
    av.push('Aparecem só vereadores com ao menos um documento registrado em seu nome no período. A lista <b>não é a composição oficial</b> da Câmara. Lei ou decreto conta no ano da publicação e pode ter sido proposto na legislatura anterior. Os nomes estão como a Câmara registrou.');
    $('#at-aviso').innerHTML = av.map(function (x) { return '<p class="nota-mini">' + x + '</p>'; }).join('');
    $('#cj').hidden = true;
    var tem = an.filter(function (y) { return LEG.temas[y]; }); $('#tm-box').hidden = !tem.length; $('#tm-ri-box').hidden = true;
    $('#tm-nd').innerHTML = tem.length ? 'Nesta legislatura, só os temas das indicações, a partir de outubro de 2023.' : '<b>Não disponibilizado:</b> as indicações deste período não estão no sistema da Câmara.';
    if (tem.length) {
      var tv = $('#tm-quem'), era = tv.value, nomes = {}; tem.forEach(function (y) { Object.keys(LEG.temas[y]).forEach(function (n) { if (n !== 'T') nomes[n] = 1; }); });
      tv.innerHTML = '<option value="T">Todos os vereadores</option>' + Object.keys(nomes).sort(function (a, b) { return a.localeCompare(b); }).map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('');
      if (nomes[era]) tv.value = era; temasAnt(tem);
    }
  }
  function temasAnt(tem) {
    var q = $('#tm-quem').value || 'T';
    var v = AT.temas.ind.nomes.map(function (_, i) { return tem.reduce(function (t, y) { return t + ((LEG.temas[y][q] || [])[i] || 0); }, 0); });
    $('#tm-ind').innerHTML = graTema(AT.temas.ind.nomes, v, { max: 6, um: 'indicação', varios: 'indicações', zero: 'Nenhuma indicação no período.' });
    $('#tm-rot').textContent = (q === 'T' ? 'todos os vereadores' : q) + ', ' + tem.join(' e ');
  }
  // ===== Assinados em conjunto =====
  function conjunto(anos) {
    var C = AT.conjunto, box = $('#cj'); if (!C) { box.hidden = true; return; }
    var q = C.quadro[anos[0]].map(function (x, i) { return [x[0]].concat([1, 2].map(function (k) { return anos.reduce(function (t, y) { return t + C.quadro[y][i][k]; }, 0); })); });
    var tot = q.reduce(function (t, x) { return t + x[1]; }, 0), cj = q.reduce(function (t, x) { return t + x[2]; }, 0);
    var L = C.docs.filter(function (x) { return anos.indexOf(String(x.ano)) >= 0; }), hom = cj - L.length;
    var ord = ['Projeto de lei', 'Requerimento de informação', 'Indicação', 'Decreto legislativo', 'Outro requerimento'];
    L.sort(function (a, b) { return ord.indexOf(a.t) - ord.indexOf(b.t) || (a.data < b.data ? 1 : -1); });
    $('#cj-res').innerHTML = 'Em ' + anos.join(' e ') + ', <b>' + cj + ' de ' + tot.toLocaleString('pt-BR') + '</b> documentos (' + (cj / tot * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%) têm a assinatura de dois ou mais vereadores. Destes, <b>' + hom + '</b> são homenagens (votos de aplauso, votos de pesar, títulos ou diplomas).';
    $('#cj-tab').innerHTML = '<thead><tr><th>Tipo</th><th>Total</th><th>Em conjunto</th></tr></thead><tbody>' + q.map(function (x) { return '<tr><th>' + x[0] + '</th><td>' + x[1].toLocaleString('pt-BR') + '</td><td><b>' + x[2] + '</b></td></tr>'; }).join('') + '</tbody>';
    $('#cj-rot').textContent = 'Ver os ' + L.length + ' que não são homenagem, e quem assinou';
    $('#cj-lista').innerHTML = L.map(function (x) {
      var todos = x.au.length >= 13 ? 'todos os 13 vereadores' : autores(x.au);
      return '<li>' + (x.ok ? '<span class="at-st ok">Aprovado</span> ' : x.resp ? '<span class="at-st ok">Respondido</span> ' : '') + '<b>' + x.t + ' ' + x.n + '/' + x.ano + '</b> · ' + dt(x.data) + ' · ' + esc(x.em) + ' <small>(' + todos + ')</small> <a href="' + spDoc(x.id) + '" rel="noopener" target="_blank">íntegra →</a></li>';
    }).join('');
  }
  // ===== Temas: o que pedem as indicações e os requerimentos de informação =====
  var CT = ['#257de0', '#f47230', '#00b894', '#6a4ce2', '#f2a600', '#ee7fac', '#0b6e75', '#9a5b2e', '#8c1d40', '#5b7f1f'];
  function graTema(nomes, v, o) {
    var tot = v.reduce(function (t, x) { return t + x; }, 0), nf = nomes.length;
    if (!tot) return '<p class="nota-mini">' + o.zero + '</p>';
    var L = nomes.map(function (n, i) { return { i: i, nome: n, v: v[i], corf: CT[i % CT.length] }; }).filter(function (x) { return x.i < nf - 2 && x.v > 0; }).sort(function (a, b) { return b.v - a.v; });
    var top = L.slice(0, o.max), resto = tot - top.reduce(function (t, x) { return t + x.v; }, 0), sd = v[nf - 1];
    var it = top.map(function (x) { return { nome: x.nome + ' (' + x.v + ')', v: x.v, corf: x.corf }; });
    if (resto) it.push({ nome: 'Outros temas (' + resto + ')', v: resto, outros: true });
    return '<p class="nota-mini"><b>' + tot + '</b> ' + (tot === 1 ? o.um : o.varios) + ' no período.</p>' + pizza(it, 12, function (n) { return n; }) + (sd ? '<p class="nota-mini">Em ' + sd + ', o resumo publicado não diz o assunto (“na forma que menciona”). Estão em “Outros temas”.</p>' : '');
  }
  function temas() {
    if ($('#at-leg').value !== '2025-2028') { var s0 = $('#at-ano').value; temasAnt(['2023', '2024'].filter(function (y) { return s0 === 'leg' || s0 === y; })); return; }
    var T = AT.temas, sel = $('#at-ano').value, anos = sel === 'ambos' ? ['2025', '2026'] : [sel], q = $('#tm-quem').value || 'T';
    var a = T.ind.nomes.map(function (_, i) { return anos.reduce(function (t, y) { return t + ((T.ind.v[y][q] || [])[i] || 0); }, 0); });
    var b = T.ri.map(function () { return 0; });
    AT.ri.forEach(function (x) { if (anos.indexOf(String(x.ano)) >= 0 && (q === 'T' || x.au.indexOf(+q) >= 0)) b[x.t]++; });
    $('#tm-ind').innerHTML = graTema(T.ind.nomes, a, { max: 6, um: 'indicação', varios: 'indicações', zero: 'Nenhuma indicação no período.' });
    $('#tm-ri').innerHTML = graTema(T.ri, b, { max: 9, um: 'requerimento de informação', varios: 'requerimentos de informação', zero: 'Nenhum requerimento de informação no período.' });
    $('#tm-rot').textContent = (q === 'T' ? 'todos os vereadores' : AT.autores[q]) + ', ' + (sel === 'ambos' ? '2025 e 2026' : sel);
  }
  function detalhe(a, anos) {
    $('#tm-quem').value = a; temas();
    var pl = AT.pl.filter(function (x) { return x.au.indexOf(a) >= 0 && anos.indexOf(String(x.ano)) >= 0; });
    var ri = AT.ri.filter(function (x) { return x.au.indexOf(a) >= 0 && anos.indexOf(String(x.ano)) >= 0; });
    var h = '<div class="box at-det"><div class="at-det-topo"><h3 class="h3-painel">' + esc(AT.autores[a]) + '</h3><button type="button" class="link-btn" id="at-fechar">Fechar ✕</button></div>';
    h += '<h4>Projetos de lei (' + pl.length + ')</h4>' + (pl.length ? '<ul class="at-lista">' + pl.map(function (x) {
      return '<li><span class="at-st ' + (x.aprovado ? 'ok' : /Arquivado/.test(x.st) ? 'arq' : 'tr') + '">' + (x.aprovado ? 'Aprovado' : /Arquivado/.test(x.st) ? 'Arquivado' : 'Tramitando') + '</span> <b>PL ' + x.n + '/' + x.ano + '</b> · ' + dt(x.data) + ' · ' + cx(x.em) + (x.au.length > 1 ? ' <small>(com ' + autores(x.au.filter(function (y) { return y !== a; })) + ')</small>' : '') + ' <a href="' + spDoc(x.id) + '" rel="noopener" target="_blank">íntegra →</a></li>';
    }).join('') + '</ul>' : '<p class="nota-mini">Nenhum no período.</p>');
    h += '<h4>Requerimentos de informação (' + ri.length + ')</h4>' + (ri.length ? '<p><button type="button" class="link-btn" id="at-ver-ri">Ver na lista de requerimentos, com as respostas →</button></p>' : '<p class="nota-mini">Nenhum no período.</p>');
    h += '<p class="nota-mini">Indicações, requerimentos de plenário e votos de pesar podem ser consultados um a um no <a href="' + SP + '/spl/consulta-autor.aspx" rel="noopener" target="_blank">Sem Papel, por autor</a>.</p></div>';
    $('#at-det').innerHTML = h;
    $('#at-fechar').onclick = function () { $('#at-det').innerHTML = ''; };
    var b = $('#at-ver-ri'); if (b) b.onclick = function () { $('#ri-autor').value = a; $('#ri-ano').value = anos.length === 1 ? anos[0] : ''; RIM = 20; reqs(); $('#requerimentos').scrollIntoView({ behavior: 'smooth' }); };
    $('#at-det').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function reqs() {
    var au = $('#ri-autor').value, an = $('#ri-ano').value, si = $('#ri-sit').value, q = sem($('#ri-busca').value).trim();
    var L = AT.ri.filter(function (x) {
      return (!au || x.au.indexOf(+au) >= 0) && (!an || String(x.ano) === an) && (!si || (si === 'com') === !!x.resp) && (!q || sem(x.em + ' ' + autores(x.au)).indexOf(q) >= 0);
    });
    var com = L.filter(function (x) { return x.resp; }), d = com.map(function (x) { return x.resp.dias; }).sort(function (a, b) { return a - b; });
    var med = d.length ? d[Math.floor(d.length / 2)] : null;
    $('#ri-kpis').innerHTML = '<div class="kpi"><b>' + L.length + '</b><span>requerimentos de informação</span></div><div class="kpi"><b>' + com.length + '</b><span>com resposta registrada na Câmara</span><small>' + (L.length ? Math.round(com.length / L.length * 100) + '% do total' : '') + '</small></div><div class="kpi"><b>' + (med == null ? '—' : med + ' dias') + '</b><span>tempo típico até a resposta</span><small>mediana, em dias corridos</small></div>';
    $('#ri-lista').innerHTML = L.slice(0, RIM).map(function (x) {
      var r = x.resp;
      return '<details class="contrato"><summary><div class="c-topo"><span class="c-num">RI ' + x.n + '/' + x.ano + ' · ' + dt(x.data) + '</span>' + (r ? '<span class="selo">Respondido em ' + r.dias + ' dias</span>' : '<span class="selo breve">Sem resposta registrada</span>') + '</div><div class="c-linha"><div class="c-quem"><strong>' + cx(x.em) + '</strong><small>' + autores(x.au) + '</small></div></div></summary>' +
        '<div class="c-corpo"><dl><dt>Autor</dt><dd>' + autores(x.au) + '</dd><dt>Protocolado</dt><dd>' + dt(x.data) + '</dd><dt>Situação na Câmara</dt><dd>' + esc(x.st) + '</dd>' +
        (r ? '<dt>Resposta da Prefeitura</dt><dd>protocolada em ' + dt(r.data) + ' (RI ' + r.n + '/' + r.ano + '), ' + r.dias + ' dias corridos depois, cerca de ' + r.uteis + ' dias úteis · <a href="' + spDoc(r.id) + '" rel="noopener" target="_blank">ler a resposta →</a></dd>' : '<dt>Resposta</dt><dd>não localizada no sistema da Câmara</dd>') +
        '</dl><p><a href="' + spDoc(x.id) + '" rel="noopener" target="_blank">Íntegra e anexos do requerimento →</a> · <a href="' + spLink(x, 12) + '" rel="noopener" target="_blank">ficha no Sem Papel</a></p></div></details>';
    }).join('') || '<p class="nota-mini">Nenhum requerimento encontrado.</p>';
    var b = $('#ri-mais'); b.hidden = L.length <= RIM; b.textContent = 'Ver mais (' + (L.length - RIM) + ')';
  }
  Promise.all([fetch('dados/camara-atividade.json?' + Date.now()).then(function (r) { return r.json(); }), fetch('dados/camara-legislaturas.json?' + Date.now()).then(function (r) { return r.json(); }).catch(function () { return null; })]).then(function (dd) {
    var d = dd[0]; LEG = dd[1];
    AT = d;
    AT.ri.sort(function (x, y) { return x.data < y.data ? 1 : x.data > y.data ? -1 : y.n - x.n; });
    $('#at-data').textContent = dt(d.atualizado);
    $('#at-exec').textContent = d.executivo.pl_2025_2026 + ' projetos de lei em 2025 e 2026, ' + d.executivo.pl_aprovados + ' aprovados';
    var ids = {}; d.ri.forEach(function (x) { x.au.forEach(function (a) { if (a <= 13) ids[a] = 1; }); });
    $('#ri-autor').innerHTML += Object.keys(ids).sort(function (a, b) { return d.autores[a].localeCompare(d.autores[b]); }).map(function (a) { return '<option value="' + a + '">' + esc(d.autores[a]) + '</option>'; }).join('');
    $('#at-leg').innerHTML = '<option value="2025-2028">2025 a 2028 (atual)</option>' + (LEG ? LEG.legs.map(function (x) { return '<option value="' + x.id + '">' + x.id.replace('-', ' a ') + '</option>'; }).join('') : '');
    $('#at-leg').onchange = function () { optAnos(); atividade(); }; optAnos();
    $('#at-ano').onchange = atividade; $('#tm-quem').onchange = temas; atividade();
    ['#ri-autor', '#ri-ano', '#ri-sit'].forEach(function (s) { $(s).onchange = function () { RIM = 20; reqs(); }; });
    $('#ri-busca').oninput = function () { RIM = 20; reqs(); };
    $('#ri-mais').onclick = function () { RIM += 40; reqs(); };
    reqs();
  }).catch(function (e) { console.error(e); });
})();
