(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function dt(s) { if (!s) return ''; var p = s.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  var MP = [], PORTAL = [], FORA = {};
  function copiaDe(url) {
    for (var i = 0; i < PORTAL.length; i++) {
      var cs = PORTAL[i].copias || [];
      for (var j = 0; j < cs.length; j++) if (cs[j].original === url) return cs[j].copia;
    }
    return '';
  }
  function cartaoMP(m) {
    var rec = m.recomenda && m.recomenda.length ? '<p class="ctrl-r"><b>O que o MP recomendou</b></p><ul>' + m.recomenda.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : '<p class="ctrl-r">O que foi recomendado está detalhado no documento original.</p>';
    var cp = m.pdf ? copiaDe(m.pdf) : '';
    var links = [];
    var pdfFora = m.pdf && FORA[m.pdf], pagFora = m.pagina && FORA[m.pagina];
    if (m.pdf && !pdfFora) links.push('<a href="' + esc(m.pdf) + '" rel="noopener">Documento (PDF)</a>');
    if (m.pdf && pdfFora && cp) links.push('<a href="' + esc(cp) + '">Documento (cópia guardada pelo Observatório)</a>');
    if (m.pagina && !pagFora) links.push('<a href="' + esc(m.pagina) + '" rel="noopener">Publicação no site da Prefeitura</a>');
    var aviso = (pdfFora || pagFora) ? '<p class="ctrl-depois"><b>Saiu do site da Prefeitura</b> em ' + dt(pdfFora || pagFora) + '. Mantemos a cópia que guardamos antes.</p>' : '';
    return '<article class="ctrl">' +
      '<p class="ctrl-meta"><span class="tag">' + esc(m.tema) + '</span> ' + esc(m.tipo) + ' · ' + dt(m.data) + '</p>' +
      '<h3>' + esc(m.titulo) + '</h3>' +
      '<p class="ctrl-org">' + esc(m.orgao) + ' · ' + esc(m.procedimento) + '</p>' +
      '<p>' + esc(m.resumo) + '</p>' + rec +
      (m.prazo ? '<p class="ctrl-prazo"><b>Prazo:</b> ' + esc(m.prazo) + '</p>' : '') +
      (m.depois ? '<p class="ctrl-depois"><b>Depois da recomendação:</b> ' + esc(m.depois) + '</p>' : '') +
      aviso + '<p class="ctrl-links">' + links.join(' · ') + '</p>' +
      '<p class="ctrl-pub">Publicado pela Prefeitura em ' + dt(m.publicado) + '</p></article>';
  }
  function desenhaMP() {
    var t = $('#mp-tema').value;
    var L = MP.filter(function (m) { return !t || m.tema === t; });
    $('#mp-lista').innerHTML = L.map(cartaoMP).join('');
  }
  function novosDoPortal() {
    var conhecidos = {};
    MP.forEach(function (m) { conhecidos[m.pagina] = 1; });
    var N = PORTAL.filter(function (p) { return !conhecidos[p.link]; });
    if (!N.length) return;
    $('#mp-novos').innerHTML = '<h3 class="h3-painel">Outras publicações encontradas no site da Prefeitura</h3><p class="sub">Encontradas pela busca automática e ainda sem resumo do Observatório.</p><ul class="ctrl-novos">' +
      N.map(function (p) {
        var c = (p.copias || [])[0];
        return '<li><a href="' + esc(p.link) + '" rel="noopener">' + esc(p.titulo) + '</a> · publicada em ' + dt(p.publicado) +
          (c ? ' · <a href="' + esc(c.copia) + '">cópia guardada</a>' : '') +
          (p.sumiu_da_busca_em ? ' · <b>saiu do site em ' + dt(p.sumiu_da_busca_em) + '</b>' : '') + '</li>';
      }).join('') + '</ul>';
  }
  function desenhaSAAE(T, id) {
    var el = document.getElementById(id || 'tce-saae-lista'); if (!el) return;
    el.innerHTML = T.map(function (a) {
      var irr = /^Irregulares/.test(a.decisao), def = a.final && irr && !/recurso/.test(a.decisao);
      return '<article class="ctrl ctrl-tce"><p class="ctrl-meta">' + esc(a.processo) + ' · ' + esc(a.situacao) + '</p>' +
        '<h3>Contas de ' + esc(a.periodo) + ' <span class="selo ' + (def ? 'selo-sem' : irr ? 'selo-atencao' : 'selo') + '">' + esc(a.decisao) + '</span></h3><ul class="ctrl-pontos">' +
        a.pontos.map(function (p) { return '<li class="cp-' + p.n + '">' + esc(p.t) + '</li>'; }).join('') + '</ul><p class="ctrl-links">' +
        a.docs.map(function (d) { return '<a href="' + esc(d.url) + '" rel="noopener">' + esc(d.rotulo) + (/TCE/.test(d.rotulo) ? '' : ' (TCE)') + '</a>'; }).join(' · ') + (a.docs.length ? ' · ' : '') +
        '<a href="' + esc(a.consulta) + '" rel="noopener">Consultar o processo no TCE</a></p></article>';
    }).join('');
  }
  function desenhaMPCamara(L) {
    var el = document.getElementById('mp-camara-lista'); if (!el) return;
    el.innerHTML = L.map(function (m) {
      return '<article class="ctrl"><p class="ctrl-meta">' + dt(m.data) + ' · ' + esc(m.autor) + '</p><h3>' + esc(m.titulo) + '</h3><p class="ctrl-meta">' + esc(m.processo) + '</p><p>' + esc(m.resumo) + '</p><ul>' + m.pontos.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul><p class="ctrl-links"><a href="' + esc(m.link) + '" rel="noopener" target="_blank">Consultar o processo no TJSP →</a></p></article>';
    }).join('');
  }
  function desenhaTCE(T) {
    $('#tce-lista').innerHTML = T.map(function (a) {
      return '<article class="ctrl ctrl-tce"><p class="ctrl-meta">' + esc(a.processo) + (a.parcial ? ' · <b>ano ainda em andamento</b>' : '') + '</p>' +
        '<h3>' + esc(a.periodo) + '</h3><ul class="ctrl-pontos">' +
        a.pontos.map(function (p) {
          return '<li class="cp-' + p.n + '">' + esc(p.t) + (p.link ? ' <a href="' + esc(p.link) + '">Ver no painel</a>' : '') + '</li>';
        }).join('') + '</ul><p class="ctrl-links"><a href="' + esc(a.pdf) + '" rel="noopener">Relatório completo do TCE (PDF)</a></p></article>';
    }).join('');
  }

  // Ações na Justiça (TJSP e-SAJ), por órgão
  var AJ_CL = function (c) { return /Improbidade/i.test(c) ? 'Improbidade' : (/Popular/i.test(c) ? 'Ação popular' : 'Ação civil pública'); };
  var AJ_IND = /Pessoas com defici|Interna[çc][ãa]o compuls|medicamento|Tratamento m[ée]dico|Sa[úu]de|Vaga|Educa[çc][ãa]o Especial|Idos|Crian/i;
  function desenhaAcoes(A, org) {
    var el = document.getElementById('aj-' + org); if (!el) return;
    var L = (A.processos || []).filter(function (p) { return (p.orgaos || []).indexOf(org) >= 0; });
    var q = document.getElementById('aj-' + org + '-qtd'); if (q) q.textContent = L.length + (L.length === 1 ? ' ação' : ' ações');
    if (!L.length) { el.innerHTML = '<p class="sub">Nenhuma ação desses tipos encontrada na última consulta (' + dt(A.atualizado) + ').</p>'; return; }
    var cont = {}; L.forEach(function (p) { var c = AJ_CL(p.classe); cont[c] = (cont[c] || 0) + 1; });
    var ind = L.filter(function (p) { return AJ_IND.test(p.assunto); }).length;
    var anos = {}; L.forEach(function (p) { anos[p.distribuicao.slice(6)] = 1; });
    var autor = function (p) {
      var at = (p.partes || []).filter(function (x) { return /Reqte|Autor|Exeqte|Requerente/i.test(x.polo); }).map(function (x) { return x.nome; });
      at = at.filter(function (v, i) { return at.indexOf(v) === i; });
      return at.length ? at.join(', ') : '—';
    };
    var h = '<div class="aj-kpis">' + ['Ação civil pública', 'Improbidade', 'Ação popular'].map(function (c) {
      return '<div class="aj-kpi"><b>' + (cont[c] || 0) + '</b><span>' + c + '</span></div>';
    }).join('') + '</div>';
    if (ind) h += '<p class="nota-box">' + ind + ' das ações tratam de atendimento a uma pessoa específica (remédio, internação, tratamento, acessibilidade). Nesses casos, o pedido na Justiça é para garantir atendimento a alguém. Não mostramos quem é.</p>';
    if (L.length > 6) h += '<div class="filtros aj-filtros"><label>Tipo<select data-f="cl"><option value="">Todos</option><option>Ação civil pública</option><option>Improbidade</option><option>Ação popular</option></select></label>' +
      '<label>Ano<select data-f="ano"><option value="">Todos</option>' + Object.keys(anos).sort().reverse().map(function (a) { return '<option>' + a + '</option>'; }).join('') + '</select></label></div>';
    h += '<div class="tab-wrap"><table class="tab aj-tab"><thead><tr><th>Processo</th><th>Tipo</th><th>Assunto</th><th>Quem entrou</th><th>Distribuição</th><th>Vara</th></tr></thead><tbody></tbody></table></div><p class="aj-mais"></p>' +
      '<p class="ctrl-pub">Consulta ao TJSP em ' + dt(A.atualizado) + '. Mandados de segurança e processos de cobrança ficam de fora.</p>';
    el.innerHTML = h;
    var lim = 15;
    function render() {
      var sc = el.querySelector('[data-f=cl]'), sa = el.querySelector('[data-f=ano]'), fc = sc ? sc.value : '', fa = sa ? sa.value : '';
      var F = L.filter(function (p) { return (!fc || AJ_CL(p.classe) === fc) && (!fa || p.distribuicao.slice(6) === fa); });
      el.querySelector('tbody').innerHTML = F.slice(0, lim).map(function (p) {
        var sit = (p.situacao || []).length ? ' <span class="aj-sit">' + esc(p.situacao.join(', ')) + '</span>' : '';
        return '<tr><td><a href="' + esc(p.link) + '" rel="noopener" target="_blank">' + esc(p.numero) + '</a>' + sit + '</td><td data-l="Tipo">' + esc(AJ_CL(p.classe)) + '</td><td data-l="Assunto">' + esc(p.assunto || '—') + '</td><td data-l="Quem entrou">' + esc(autor(p)) + '</td><td data-l="Distribuição">' + esc(p.distribuicao) + '</td><td data-l="Vara">' + esc(p.vara || '') + '</td></tr>';
      }).join('') || '<tr><td colspan="6">Nenhuma ação com esse filtro.</td></tr>';
      var m = el.querySelector('.aj-mais');
      m.innerHTML = F.length > lim ? '<button class="link-btn" type="button">Mostrar mais ' + Math.min(15, F.length - lim) + ' de ' + (F.length - lim) + ' →</button>' : '';
      var b = m.querySelector('button'); if (b) b.onclick = function () { lim += 15; render(); };
    }
    el.querySelectorAll('select').forEach(function (s) { s.onchange = function () { lim = 15; render(); }; });
    render();
  }
  fetch('dados/controle-mp-portal.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { itens: [] }; }).catch(function () { return { itens: [] }; })
    .then(function (p) {
      PORTAL = p.itens || []; FORA = p.fora_do_ar || {};
      return fetch('dados/controle.json?' + Date.now()).then(function (r) { return r.json(); });
    }).then(function (d) {
      MP = d.mp.slice().sort(function (a, b) { return a.data < b.data ? 1 : -1; });
      var temas = {};
      MP.forEach(function (m) { temas[m.tema] = 1; });
      $('#mp-tema').innerHTML += Object.keys(temas).sort().map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
      $('#mp-tema').onchange = desenhaMP;
      $('#mp-qtd').textContent = MP.length + ' recomendações';
      desenhaMP(); novosDoPortal(); desenhaTCE(d.tce); desenhaSAAE(d.tce_saae || []); desenhaSAAE(d.tce_camara || [], 'tce-camara-lista'); desenhaMPCamara(d.mp_camara || []);
      var irr = function (L) { return (L || []).filter(function (a) { return /^Irregulares/.test(a.decisao); }).length; }, julg = function (L) { return (L || []).filter(function (a) { return !/an[aá]lise/i.test(a.decisao); }).length; };
      var r = $('#res-pref'); if (r) r.textContent = MP.length + ' recomendações do MP · ' + d.tce.length + ' relatórios do TCE';
      r = $('#res-cam'); if (r) r.textContent = irr(d.tce_camara) + ' de ' + julg(d.tce_camara) + ' contas irregulares · ' + (d.mp_camara || []).length + ' ação do MP';
      r = $('#res-saae'); if (r) r.textContent = irr(d.tce_saae) + ' de ' + julg(d.tce_saae) + ' contas irregulares na 1ª decisão';
      fetch('dados/acoes-judiciais.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (A) {
        if (!A) return;
        ['prefeitura', 'camara', 'saae'].forEach(function (o) { desenhaAcoes(A, o); });
        var n = function (o) { return A.processos.filter(function (p) { return (p.orgaos || []).indexOf(o) >= 0; }).length; };
        [['#res-pref', 'prefeitura'], ['#res-cam', 'camara'], ['#res-saae', 'saae']].forEach(function (x) { var e = $(x[0]); if (e) e.textContent += ' · ' + n(x[1]) + ' na Justiça'; });
      });
    });
})();
