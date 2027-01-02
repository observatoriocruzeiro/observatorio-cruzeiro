(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var D, lim = 20;

  function pdf(d) {
    if (d.anexos && d.anexos.length) return D.pdf.replace('{id}', d.anexos[0].id).replace('{tipo}', d.anexos[0].tipo);
    return null;
  }
  function ficha(d) {
    return D.ficha.replace('{numero}', encodeURIComponent(d.numero)).replace('{data}', encodeURIComponent(d.data));
  }
  function casaNumero(q, d) {
    var m = q.match(/^0*(\d+)\s*(?:\/\s*(\d{2,4}))?$/);
    if (!m) return false;
    if (+m[1] !== d.n) return false;
    if (!m[2]) return true;
    var a = m[2].length === 2 ? 2000 + +m[2] : +m[2];
    return a === d.ano;
  }

  function filtra() {
    var q = $('#dc-busca').value.trim(), qn = norm(q), t = $('#dc-tema').value, a = $('#dc-ano').value;
    var termos = qn.split(/\s+/).filter(Boolean);
    return D.decretos.filter(function (d) {
      if (t && d.temas.indexOf(t) < 0) return false;
      if (a && String(d.ano) !== a) return false;
      if (!q) return true;
      if (casaNumero(q, d)) return true;
      var txt = norm(d.ementa + ' ' + d.numero + ' ' + d.temas.join(' ') + ' ' + (d.grafia || []).map(function (g) { return g[1]; }).join(' '));
      return termos.every(function (w) { return txt.indexOf(w) >= 0; });
    });
  }

  function render() {
    var F = filtra();
    $('#dc-conta').textContent = F.length + (F.length === 1 ? ' decreto encontrado' : ' decretos encontrados');
    $('#dc-lista').innerHTML = F.slice(0, lim).map(function (d) {
      var p = pdf(d);
      return '<article class="dc-item"><div class="dc-topo"><b>Decreto nº ' + esc(d.numero) + '</b><span>' + esc(d.data || 'sem data') + '</span></div>' +
        '<p>' + esc(d.ementa || '(ementa não cadastrada no portal)') + '</p>' +
        (d.nota ? '<p class="dc-nota">Nota do Observatório: ' + esc(d.nota) + ' Usamos o ano do número.</p>' : '') +
        (d.grafia ? '<p class="dc-nota">Nota do Observatório: erro de digitação na ementa do portal. ' + d.grafia.map(function (g) { return '\u201c' + esc(g[0]) + '\u201d: leia-se \u201c' + esc(g[1]) + '\u201d'; }).join('; ') + '. Mantivemos o texto do portal.</p>' : '') +
        '<div class="dc-pe">' + d.temas.map(function (x) { return '<span class="dc-tema">' + esc(x) + '</span>'; }).join('') +
        '<span class="dc-links">' + (p ? '<a href="' + esc(p) + '" target="_blank" rel="noopener">PDF</a>' : '<span class="dc-sem">sem PDF no portal</span>') +
        '<a href="' + esc(ficha(d)) + '" target="_blank" rel="noopener">Ficha no portal</a></span></div></article>';
    }).join('') || '<p class="sub">Nenhum decreto com esses filtros.</p>';
    var m = $('#dc-mais');
    m.hidden = F.length <= lim;
    m.textContent = 'Ver mais ' + Math.min(20, F.length - lim) + ' de ' + Math.max(0, F.length - lim);
  }

  function lacunas() {
    var L = D.lacunas, anos = Object.keys(L).sort().reverse();
    $('#dc-lac').innerHTML = anos.map(function (a) {
      var x = L[a], f = x.faltam;
      var lista = f.length ? f.join(', ') : 'nenhum';
      return '<tr><td data-l="Ano">' + a + '</td><td data-l="No portal">' + x.cadastrados + '</td><td data-l="Maior número">' + x.maior + '</td><td data-l="Ausentes"><b>' + f.length + '</b>' +
        (f.length ? ' <details><summary>ver números</summary><span class="dc-falt">' + esc(lista) + '</span></details>' : '') + '</td></tr>';
    }).join('');
  }

  function kpis() {
    var tot = D.decretos.length, comPdf = D.decretos.filter(function (d) { return pdf(d); }).length;
    var anos = Object.keys(D.lacunas).sort(), ult = anos[anos.length - 1], ua = D.lacunas[ult];
    var aus = anos.reduce(function (s, a) { return s + D.lacunas[a].faltam.length; }, 0);
    $('#dc-kpis').innerHTML =
      '<div class="kpi"><b>' + tot.toLocaleString('pt-BR') + '</b><span>decretos no portal</span><small>De ' + anos[0] + ' a ' + ult + '. ' + comPdf.toLocaleString('pt-BR') + ' com PDF.</small></div>' +
      '<div class="kpi"><b>' + ua.cadastrados + '</b><span>decretos de ' + ult + '</span><small>O maior número cadastrado é ' + ua.maior + '.</small></div>' +
      '<div class="kpi kpi-atencao"><b>' + aus.toLocaleString('pt-BR') + '</b><span>números ausentes</span><small>Somando todos os anos. Veja abaixo, ano a ano.</small></div>';
  }

  fetch('dados/decretos.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
    D = j;
    var temas = {}; D.decretos.forEach(function (d) { d.temas.forEach(function (t) { temas[t] = (temas[t] || 0) + 1; }); });
    $('#dc-tema').innerHTML += Object.keys(temas).sort(function (a, b) { return a === 'Outros' ? 1 : b === 'Outros' ? -1 : a.localeCompare(b); })
      .map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + ' (' + temas[t] + ')</option>'; }).join('');
    $('#dc-ano').innerHTML += Object.keys(D.lacunas).sort().reverse().map(function (a) { return '<option>' + a + '</option>'; }).join('');
    var q = new URLSearchParams(location.search).get('q'); if (q) $('#dc-busca').value = q;
    ['#dc-busca', '#dc-tema', '#dc-ano'].forEach(function (s) { $(s).addEventListener('input', function () { lim = 20; render(); }); });
    $('#dc-mais').onclick = function () { lim += 20; render(); };
    kpis(); lacunas(); render();
  }).catch(function () { $('#dc-lista').innerHTML = '<p class="sub">Não foi possível carregar os decretos agora.</p>'; });
})();
