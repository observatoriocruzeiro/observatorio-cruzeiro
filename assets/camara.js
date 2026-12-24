(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function curto(v) { v = v || 0; return Math.abs(v) >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : Math.abs(v) >= 1e3 ? 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl.format(v); }
  function sem(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function cap(t) { t = String(t || ''); return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Da|Do|Dos|Das|E) /g, function (m) { return m.toLowerCase(); }).replace(/\b(Ltda|Me|Epp|Eireli|S\/a|Uvesp|Cie)\b/gi, function (m) { return m.toUpperCase(); }) : t; }
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var D = {}, ANOS = [], ANO = null, MOSTRA = 40;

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
  function mostrar(a) {
    ANO = a; var d = D[a]; if (!d) return;
    document.querySelectorAll('[data-ano]').forEach(function (el) { el.textContent = a; });
    $('#atualizado').textContent = 'Dados do TCE-SP até ' + MES[d.ate_mes - 1] + ' de ' + a + '.';
    kpis(d);
    $('#cm-elementos').innerHTML = barraLista(d.elementos, 12);
    $('#cm-forn').innerHTML = barraLista(d.fornecedores, 12) + '<p class="nota-mini">Sem a folha de pagamento.' + (d.pessoa_fisica ? ' Pessoas físicas, somadas e sem nome: ' + curto(d.pessoa_fisica.empenhado) + '.' : '') + '</p>';
    meses(d); modal(d); extras(a);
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
    mostrar(+sel.value);
  }).catch(function (e) { console.error(e); });
})();
