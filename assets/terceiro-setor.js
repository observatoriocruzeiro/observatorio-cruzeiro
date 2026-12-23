(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  function curto(v) { v = v || 0; if (Math.abs(v) < 1) return 'R$ 0'; return Math.abs(v) >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : Math.abs(v) >= 1e3 ? 'R$ ' + Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil' : brl.format(v); }
  function br(d) { d = String(d || ''); return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : d; }
  function sem(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function dig(t) { return String(t || '').replace(/\D/g, ''); }
  function titulo(n) { n = String(n || ''); return n.toLowerCase().replace(/(^|[\s(\/-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Da|Do|Dos|Das|E|A|O) /g, function (m) { return m.toLowerCase(); }).replace(/\b(Aba|Apae|Adamc|Acpac|Ibeil|Semis|Rm)\b/g, function (m) { return m.toUpperCase(); }); }
  var ANO = new Date().getFullYear(), L = [], MOSTRA = 15;
  var PAGINAS = { '47.431.697/0001-19': 'santacasa.html' };

  function barras(p) {
    var anos = Object.keys(p).sort(), mx = Math.max.apply(null, anos.map(function (a) { return p[a].valor; }).concat([1]));
    if (!anos.length) return '<p class="nota-mini">Nenhum pagamento da Prefeitura registrado no TCE.</p>';
    return '<div class="ts-barras" role="img" aria-label="Valores por ano">' + anos.map(function (a) {
      var v = p[a].valor, h = Math.max(2, Math.round(v / mx * 70));
      return '<div class="ts-b" title="' + a + ': ' + brl.format(v) + (p[a].so_empenho ? ' (empenhado)' : ' pagos') + '"><span class="ts-v">' + (v >= 1 ? curto(v).replace('R$ ', '') : '') + '</span><i style="height:' + h + 'px"' + (p[a].so_empenho ? ' class="emp"' : '') + '></i><span class="ts-a">' + a.slice(2) + '</span></div>';
    }).join('') + '</div>';
  }

  function ficha(e) {
    var p = e.pagamentos, rc = e.receita || {}, anos = Object.keys(p).sort();
    var ult = anos.length ? anos[anos.length - 1] : null;
    var id = 'e' + dig(e.cnpj);
    var rec = rc.situacao ? '<span class="selo ' + (/ativa/i.test(rc.situacao) ? 'selo-ok' : 'selo-sem') + '">Receita: ' + esc(rc.situacao) + '</span>' : '';
    var em = e.emendas.length ? '<h4>Emendas parlamentares (' + e.emendas.length + ')</h4><ul class="lista-caixa">' + e.emendas.slice().sort(function (a, b) { return String(b.numero).localeCompare(String(a.numero)); }).map(function (x) {
      return '<li><b>' + esc(x.numero) + '</b> · ' + esc(titulo(x.autor)) + ' · indicada ' + curto(x.indicado) + ' · empenhada ' + curto(x.empenhado) + ' · paga ' + curto(x.pago) + (x.situacao ? ' <small>(' + esc(x.situacao) + ')</small>' : '') + '<br><small>' + esc(x.objeto || '') + ' · <a href="emendas.html#' + (x.esfera || 'municipal') + '">ver em Emendas</a></small></li>';
    }).join('') + '</ul>' : '';
    var docs = e.docs.length ? '<h4>Publicações da Prefeitura (' + e.docs.length + ')</h4><ul class="lista-caixa ts-docs">' + e.docs.slice().reverse().map(function (d) {
      return '<li><b>' + esc(br(d.data)) + '</b> · <a href="' + esc(d.url) + '" rel="noopener" target="_blank">' + esc(d.titulo) + '</a>' + ((d.pdfs || []).length ? '<br><small>' + d.pdfs.map(function (f) { return '<a href="' + esc(f.url) + '" rel="noopener" target="_blank">📄 ' + esc(f.nome) + '</a>'; }).join(' · ') + '</small>' : '') + '</li>';
    }).join('') + '</ul>' : '<p class="nota-mini">Nenhuma convocação, termo ou aditivo desta entidade encontrado no site da Prefeitura.</p>';
    var tab = anos.length ? '<table class="tabela ts-tab"><thead><tr><th>Ano</th><th class="r">Empenhado</th><th class="r">Pago</th><th>Como</th></tr></thead><tbody>' + anos.slice().reverse().map(function (a) {
      return '<tr><td>' + a + '</td><td class="r">' + brl.format(p[a].empenhado) + '</td><td class="r">' + (p[a].so_empenho ? '<small>não informado</small>' : brl.format(p[a].pago)) + '</td><td><small>' + esc(p[a].como || '') + '</small></td></tr>';
    }).join('') + '</tbody></table>' : '';
    var si = e.sinais.length ? '<ul class="ts-sinais">' + e.sinais.map(function (s) { return '<li>' + esc(s.texto) + '</li>'; }).join('') + '</ul>' : '';
    return '<details class="contrato ts-ent" id="' + id + '"><summary>' +
      '<div class="c-topo"><span class="c-num">CNPJ ' + esc(e.cnpj) + (e.filiais.length ? ' e filial' : '') + '</span>' + rec + (e.sinais.length ? '<span class="selo selo-atencao">' + e.sinais.length + (e.sinais.length > 1 ? ' pontos' : ' ponto') + ' de atenção</span>' : '') + '</div>' +
      '<div class="c-linha"><div class="c-quem"><strong>' + esc(titulo(e.nome)) + '</strong><small>' + (ult ? 'recebe desde ' + anos[0] + ', último registro em ' + ult : 'sem pagamento registrado') + ' · ' + e.emendas.length + (e.emendas.length === 1 ? ' emenda' : ' emendas') + ' · ' + e.docs.length + (e.docs.length === 1 ? ' publicação' : ' publicações') + '</small></div>' +
      '<div class="c-valor"><b>' + curto(e.total) + '</b><small>no total' + (ult ? ' · ' + curto(p[ult].valor) + ' em ' + ult : '') + '</small></div></div>' +
      '</summary><div class="c-corpo">' + si + barras(p) +
      (PAGINAS[e.cnpj] ? '<p><a href="' + PAGINAS[e.cnpj] + '">Veja a página completa desta entidade →</a></p>' : '') +
      (rc.abertura ? '<p class="nota-mini">Aberta em ' + esc(br(rc.abertura)) + (rc.atividade ? ' · ' + esc(rc.atividade) : '') + (rc.natureza ? ' · ' + esc(rc.natureza) : '') + '. Consulta à Receita em ' + esc(br(rc.consultado)) + '.</p>' : '') +
      tab + em + docs + '</div></details>';
  }

  function desenhar() {
    var q = sem($('#ts-busca').value).trim(), f = $('#ts-filtro').value;
    var lista = L.filter(function (e) {
      if (q && sem(e.nome + ' ' + e.cnpj).indexOf(q) < 0 && !(dig(q).length >= 4 && dig(e.cnpj).indexOf(dig(q)) >= 0)) return false;
      if (f === 'recentes' && !(e.pagamentos[ANO] || e.pagamentos[ANO - 1])) return false;
      if (f === 'emendas' && !e.emendas.length) return false;
      if (f === 'sinais' && !e.sinais.length) return false;
      return true;
    });
    $('#ts-qtd').textContent = lista.length + (lista.length === 1 ? ' entidade' : ' entidades');
    $('#ts-lista').innerHTML = lista.slice(0, q || f ? 999 : MOSTRA).map(ficha).join('') +
      (!q && !f && lista.length > MOSTRA ? '<button type="button" class="btn-mais" id="ts-mais">Ver todas (' + (lista.length - MOSTRA) + ' restantes)</button>' : '');
    var b = $('#ts-mais'); if (b) b.onclick = function () { MOSTRA = 999; desenhar(); };
  }

  fetch('dados/terceiro-setor.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    L = d.entidades;
    var soma = function (a) { return L.reduce(function (t, e) { return t + ((e.pagamentos[a] || {}).valor || 0); }, 0); };
    var n = function (a) { return L.filter(function (e) { return (e.pagamentos[a] || {}).valor > 0.5; }).length; };
    var semSC = function (a) { return L.reduce(function (t, e) { return t + (e.cnpj === '47.431.697/0001-19' ? 0 : ((e.pagamentos[a] || {}).valor || 0)); }, 0); };
    $('#ts-kpis').innerHTML =
      '<div class="kpi"><b>' + n(ANO) + '</b><span>entidades receberam em ' + ANO + '</span><small>' + n(ANO - 1) + ' em ' + (ANO - 1) + '</small></div>' +
      '<div class="kpi"><b>' + curto(soma(ANO)) + '</b><span>pagos em ' + ANO + '</span><small>' + curto(soma(ANO - 1)) + ' em ' + (ANO - 1) + '</small></div>' +
      '<div class="kpi"><b>' + curto(semSC(ANO)) + '</b><span>sem a Santa Casa, em ' + ANO + '</span><small>' + curto(semSC(ANO - 1)) + ' em ' + (ANO - 1) + '</small></div>' +
      '<div class="kpi"><b>' + L.reduce(function (t, e) { return t + e.docs.length; }, 0) + '</b><span>publicações da Prefeitura</span><small>convocações, termos e aditivos desde 2022</small></div>';
    var S = L.filter(function (e) { return e.sinais.length; });
    $('#ts-sinais').innerHTML = S.length ? '<ul class="lista-caixa">' + S.map(function (e) {
      return '<li><a href="#e' + dig(e.cnpj) + '"><b>' + esc(titulo(e.nome)) + '</b></a> · ' + curto(e.total) + ' no total<br><small>' + e.sinais.map(function (s) { return esc(s.texto); }).join('<br>') + '</small></li>';
    }).join('') + '</ul>' : '<p class="nota-mini">Nenhum ponto de atenção no momento.</p>';
    $('#ts-busca').oninput = desenhar; $('#ts-filtro').onchange = desenhar;
    desenhar();
    function abrir() {
      var h = location.hash.slice(1); if (!/^e\d{14}$/.test(h)) return;
      if (!document.getElementById(h)) { MOSTRA = 999; desenhar(); }
      var el = document.getElementById(h); if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); }
    }
    abrir(); window.addEventListener('hashchange', abrir);
    document.addEventListener('click', function (ev) { var a = ev.target.closest('#ts-sinais a'); if (a) setTimeout(abrir, 0); });
  });
})();
