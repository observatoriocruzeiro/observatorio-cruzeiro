(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function curto(v) { v = v || 0; return Math.abs(v) >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : Math.abs(v) >= 1e3 ? 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl.format(v); }
  function sem(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function cap(t) { t = String(t || ''); return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Da|Do|Dos|Das|E) /g, function (m) { return m.toLowerCase(); }).replace(/\b(Ltda|Me|Epp|Eireli|S\/a|Uvesp|Cie)\b/gi, function (m) { return m.toUpperCase(); }) : t; }
  var ESCOLA = /elecruz|escola do legislativo|escola legislativa/i;
  var CURSO = /\bcurso|capacita|treinamento destinad|semin[aá]rio|palestra|oficina pr[aá]tica/i;
  var D = {}, ANOS = [], MOSTRA = 40;

  function barraLista(itens, total, n) {
    var mx = itens.length ? itens[0].empenhado : 1;
    var top = itens.slice(0, n), resto = itens.slice(n).reduce(function (t, x) { return t + x.empenhado; }, 0);
    return '<ul class="cm-barras">' + top.map(function (x) {
      return '<li><div class="cm-bl"><span>' + esc(cap(x.nome)) + '</span><b>' + curto(x.empenhado) + '</b></div><i style="width:' + Math.max(1, x.empenhado / mx * 100).toFixed(1) + '%"></i></li>';
    }).join('') + (resto > 1 ? '<li class="cm-resto"><div class="cm-bl"><span>Outros</span><b>' + curto(resto) + '</b></div></li>' : '') + '</ul>';
  }

  function linha(e, ano) {
    return '<tr><td class="nw">' + esc(e.data) + '</td><td class="nw">' + esc(e.nr) + '</td><td><b>' + esc(cap(e.credor)) + '</b>' +
      (e.historico ? '<br><small>' + esc(e.historico.length > 260 ? e.historico.slice(0, 260) + '…' : e.historico) + '</small>' : '') +
      '<br><small class="nota-mini">' + esc(e.elemento) + (e.modalidade && !/outros/i.test(e.modalidade) ? ' · ' + esc(e.modalidade) : '') + '</small></td>' +
      '<td class="r nw">' + brl.format(e.empenhado) + '</td><td class="r nw">' + (e.pago ? brl.format(e.pago) : '<small>não pago</small>') + '</td></tr>';
  }

  function tabelaMini(lista) {
    if (!lista.length) return '<p class="nota-mini">Nenhum empenho encontrado.</p>';
    return '<div class="tabela-box"><table class="tabela"><thead><tr><th>Data</th><th>Empenho</th><th>Fornecedor e objeto</th><th class="r">Empenhado</th><th class="r">Pago</th></tr></thead><tbody>' +
      lista.map(function (e) { return linha(e); }).join('') + '</tbody></table></div>';
  }

  function painelAno() {
    var a = +$('#cm-ano').value, d = D[a]; if (!d) return;
    $('#cm-ano-rot').textContent = a + (d.ate_mes < 12 ? ' (até ' + d.ate_mes_nome + ')' : '');
    $('#cm-sub').innerHTML = 'Em ' + a + (d.ate_mes < 12 ? ', até ' + d.ate_mes_nome : '') + ', a Câmara empenhou <b>' + curto(d.total.empenhado) + '</b> e pagou <b>' + curto(d.total.pago) + '</b>.' +
      (d.pessoa_fisica ? ' Pagamentos a pessoas físicas somaram ' + curto(d.pessoa_fisica.pago) + ' em ' + d.pessoa_fisica.empenhos + ' empenhos.' : '');
    $('#cm-elementos').innerHTML = barraLista(d.elementos, d.total.empenhado, 12);
    $('#cm-forn').innerHTML = barraLista(d.fornecedores, d.total.empenhado, 12) + '<p class="nota-mini">Sem a folha de pagamento e sem pessoas físicas.</p>';
  }

  function listaAno() {
    var a = +$('#cm-ano2').value, d = D[a]; if (!d) return;
    var q = sem($('#cm-busca').value).trim();
    var L = d.empenhos.slice().reverse().filter(function (e) { return !q || sem(e.credor + ' ' + e.historico + ' ' + e.nr + ' ' + e.elemento).indexOf(q) >= 0; });
    $('#cm-qtd').textContent = L.length + (L.length === 1 ? ' empenho' : ' empenhos') + ' · ' + brl.format(L.reduce(function (t, e) { return t + e.empenhado; }, 0)) + ' empenhados';
    $('#cm-tab tbody').innerHTML = L.slice(0, MOSTRA).map(function (e) { return linha(e, a); }).join('');
    var b = $('#cm-mais'); b.hidden = L.length <= MOSTRA; b.textContent = 'Ver mais (' + (L.length - MOSTRA) + ' restantes)';
  }

  function escola() {
    var esc_ = [], cur = [];
    ANOS.forEach(function (a) {
      D[a].empenhos.forEach(function (e) {
        var t = e.historico + ' ' + e.credor;
        if (ESCOLA.test(t)) esc_.push(e); else if (CURSO.test(e.historico) || /^servi[cç]o de sele[cç][aã]o e treinamento/i.test(e.elemento)) cur.push(e);
      });
    });
    function ord(x) { return x.sort(function (p, q) { return (q.data.slice(6) + q.data.slice(3, 5) + q.data.slice(0, 2)).localeCompare(p.data.slice(6) + p.data.slice(3, 5) + p.data.slice(0, 2)); }); }
    ord(esc_); ord(cur);
    var s = function (x, k) { return x.reduce(function (t, e) { return t + e[k]; }, 0); };
    var ult = ANOS[ANOS.length - 1], du = D[ult];
    var curRec = cur.filter(function (e) { return +e.data.slice(6) >= 2025; });
    $('#cm-elecruz-kpis').innerHTML =
      '<div class="kpi"><b>' + curto(s(esc_, 'empenhado')) + '</b><span>empenhados citando a Escola</span><small>' + esc_.length + ' empenhos, ' + curto(s(esc_, 'pago')) + ' pagos</small></div>' +
      '<div class="kpi"><b>' + curto(s(curRec, 'empenhado')) + '</b><span>em cursos e capacitações desde 2025</span><small>' + curRec.length + ' empenhos, incluindo hospedagem e lanches ligados aos cursos</small></div>';
    $('#cm-elecruz').innerHTML = tabelaMini(esc_);
    $('#cm-cursos').innerHTML = tabelaMini(cur.slice(0, 40));
    $('#cm-elecruz-nota').textContent = 'Dados do TCE até ' + du.ate_mes_nome + ' de ' + ult + '. Até essa data, nenhum empenho da Câmara cita plataforma de ensino a distância da Escola do Legislativo. A busca é feita pelo texto do empenho: uma despesa da Escola descrita de outro jeito pode não aparecer aqui.';
  }

  fetch('dados/camara-anos.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (x) {
    ANOS = x.anos;
    return Promise.all(ANOS.map(function (a) { return fetch('dados/camara-' + a + '.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) { D[a] = d; }); }));
  }).then(function () {
    var op = ANOS.slice().reverse().map(function (a) { return '<option value="' + a + '">' + a + '</option>'; }).join('');
    $('#cm-ano').innerHTML = op; $('#cm-ano2').innerHTML = op;
    $('#cm-ano').onchange = painelAno;
    $('#cm-ano2').onchange = function () { MOSTRA = 40; listaAno(); };
    $('#cm-busca').oninput = function () { MOSTRA = 40; listaAno(); };
    $('#cm-mais').onclick = function () { MOSTRA += 80; listaAno(); };
    painelAno(); listaAno(); if (document.getElementById('cm-elecruz')) escola();
  }).catch(function (e) { console.error(e); });
})();
