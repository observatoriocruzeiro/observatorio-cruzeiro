(function () {
  'use strict';
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function plano(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  var ABREV = { r: 'rua', av: 'avenida', dr: 'doutor', dra: 'doutora', prof: 'professor', profa: 'professora', cap: 'capitao', cel: 'coronel', eng: 'engenheiro', ver: 'vereador', pca: 'praca', jd: 'jardim', vl: 'vila', sta: 'santa', sto: 'santo', maj: 'major', pe: 'padre' };
  function chave(t) { return plano(t).split(' ').map(function (p) { return ABREV[p] || p; }).join(' '); }
  function legivel(s) {
    s = String(s || '');
    var l = s.replace(/[^A-Za-zÀ-ÿ]/g, ''), m = l.replace(/[^A-ZÀ-Þ]/g, '');
    if (l.length > 20 && m.length / l.length > 0.7) { s = s.toLowerCase(); s = s.charAt(0).toUpperCase() + s.slice(1); }
    return s;
  }
  var TIPOS = {
    obra: { r: 'Obras', um: 'Obra', c: '#B9470B' }, contrato: { r: 'Contratos', um: 'Contrato', c: '#1D5FA8' }, pagamento: { r: 'Pagamentos', um: 'Pagamento', c: '#5B616B' },
    emenda: { r: 'Emendas', um: 'Emenda', c: '#6D35C4' }, escola: { r: 'Escolas', um: 'Escola', c: '#237A16' }, saude: { r: 'Saúde', um: 'Unidade de saúde', c: '#B8175A' }
  };
  var ORDEM = ['obra', 'emenda', 'contrato', 'escola', 'saude', 'pagamento'];
  var ORG = { prefeitura: 'Prefeitura', saae: 'SAAE' };
  var D, LIGADO = {}, POR = {}, mapa, camada, FOCO = null, INDICE = [], SEM = 10, marcas = {};
  ORDEM.forEach(function (t) { LIGADO[t] = true; });

  function passa(x) {
    if (!LIGADO[x.t]) return false;
    if (x.t === 'escola' || x.t === 'saude') return true; // existem hoje: não dependem do ano nem do órgão
    if ($('#mp-ano').value && String(x.ano) !== $('#mp-ano').value) return false;
    if ($('#mp-org').value && x.org !== $('#mp-org').value) return false;
    return true;
  }
  function dist(a, b) { var k = Math.PI / 180, x = (b.lon - a.lon) * k * Math.cos(a.lat * k), y = (b.lat - a.lat) * k; return Math.sqrt(x * x + y * y) * 6371000; }
  function doLugar(id) { return (POR[id] || []).filter(passa); }

  function cartao(x, aqui) {
    var T = TIPOS[x.t], h = '<div class="mp-it"><span class="mp-tag" style="--c:' + T.c + '"><i></i>' + T.um + (x.ano ? ' · ' + x.ano : '') + (ORG[x.org] ? ' · ' + ORG[x.org] : '') + '</span>';
    if (x.t === 'escola') {
      h += '<p>Escola ' + esc(String(x.org).toLowerCase()) + ' · ' + esc(x.txt) + '</p>';
      if (x.alunos) h += '<p>' + x.alunos.toLocaleString('pt-BR') + ' alunos</p>';
      (x.ideb || []).forEach(function (i) { h += '<p>IDEB ' + x.ideb_ano + ', ' + esc(i[0].toLowerCase()) + ': <b>' + String(i[1]).replace('.', ',') + '</b></p>'; });
    } else if (x.t === 'saude') {
      h += '<p>' + esc(x.tipo) + ' · gestão ' + esc(String(x.org).toLowerCase()) + '<br>' + esc(x.txt) + '</p>';
    } else {
      var txt = legivel(x.txt || x.nat);
      h += '<p>' + (x.nat && x.txt ? '<b>' + esc(x.nat) + '.</b> ' : '') + esc(txt) + '</p>';
      var rot = { contratado: 'valor contratado', homologado: 'valor homologado', estimado: 'valor estimado', indicado: 'valor indicado', pago: 'pago' }[x.vr] || '';
      if (x.v || x.t === 'pagamento') h += '<p><span class="mp-val">' + brl.format(x.v || 0) + '</span> <small>' + rot + (x.n > 1 ? ' em ' + x.n + ' empenhos' : '') + '</small></p>';
      if (x.t === 'pagamento' && x.emp - x.v > 0.5) h += '<p><small>Empenhado: ' + brl.format(x.emp) + '</small></p>';
      if (x.t === 'emenda') h += '<p><small>Já pago: ' + brl.format(x.pg || 0) + '</small></p>';
      if (x.quem && x.quem.length) h += '<p><small>' + (x.t === 'pagamento' ? 'Quem recebeu' : 'Contratado') + ': ' + x.quem.map(esc).join('; ') + '</small></p>';
      if (aqui && x.l && x.l.length > 1) h += '<p><small>O valor é do total, que inclui ' + x.l.length + ' lugares: ' + x.l.map(function (i) { return esc(D.lugares[i].nome); }).join('; ') + '.</small></p>';
    }
    h += '<p><small>Situação: ' + esc(x.sit) + (x.ref ? ' · ' + esc(x.ref) : '') + '</small></p>';
    return h + (x.url ? '<a href="' + esc(x.url) + '"' + (/^http/.test(x.url) ? ' target="_blank" rel="noopener"' : '') + '>Ver na fonte</a>' : '') + '</div>';
  }
  function ordenar(L) { return L.slice().sort(function (a, b) { return ORDEM.indexOf(a.t) - ORDEM.indexOf(b.t) || (b.ano || 0) - (a.ano || 0) || (b.v || 0) - (a.v || 0); }); }
  function cartoes(L) {
    L = ordenar(L);
    var pg = L.filter(function (x) { return x.t === 'pagamento'; }), res = L.filter(function (x) { return x.t !== 'pagamento'; });
    return res.map(function (x) { return cartao(x, true); }).join('') +
      (pg.length ? '<details class="mp-pag"' + (res.length ? '' : ' open') + '><summary>' + pg.length + (pg.length === 1 ? ' pagamento' : ' pagamentos') + '</summary>' + pg.map(function (x) { return cartao(x, true); }).join('') + '</details>' : '');
  }
  function cabeca(l, tag) {
    return '<' + tag + '>' + esc(l.nome) + '</' + tag + '>' + (l.bairro && l.bairro !== l.nome ? '<p class="mp-sub">' + esc(l.bairro) + '</p>' : '') + (l.aprox ? '<p><span class="mp-aprox">Local aproximado, pelo bairro</span></p>' : '');
  }

  function desenhar() {
    camada.clearLayers(); marcas = {};
    var G = {}, n = 0, vistos = 0;
    D.itens.forEach(function (x) { if (passa(x)) vistos++; });
    Object.keys(D.lugares).forEach(function (id) {
      var L = doLugar(id); if (!L.length) return;
      var l = D.lugares[id], k = l.lat + ',' + l.lon;
      (G[k] = G[k] || []).push({ id: id, l: l, itens: L });
    });
    Object.keys(G).forEach(function (k) {
      var g = G[k], todos = [].concat.apply([], g.map(function (x) { return x.itens; }));
      n++;
      var t = ordenar(todos)[0].t;
      // Prédio público manda na cor do ponto: a escola continua verde mesmo com contrato nela.
      ['escola', 'saude'].forEach(function (f) { if (LIGADO[f] && todos.some(function (x) { return x.t === f; })) t = f; });
      var q = todos.length, tam = q === 1 ? 20 : Math.min(42, 24 + Math.round(Math.log(q) * 4)), ap = g.every(function (x) { return x.l.aprox; });
      var m = L.marker([g[0].l.lat, g[0].l.lon], {
        icon: L.divIcon({ className: '', iconSize: [tam, tam], html: '<div class="mp-ic' + (ap ? ' ap' : '') + '" style="--c:' + TIPOS[t].c + ';width:' + tam + 'px;height:' + tam + 'px">' + (q > 1 ? q : '') + '</div>' }),
        title: g[0].l.nome, alt: g[0].l.nome + ', ' + q + (q === 1 ? ' registro' : ' registros'), zIndexOffset: ap ? -500 : 0
      });
      m.bindPopup(function () { return '<div class="mp-pop">' + g.map(function (x) { return cabeca(x.l, 'h2') + cartoes(x.itens); }).join('') + '</div>'; }, { maxWidth: Math.min(330, mapa.getSize().x - 70), minWidth: 220 });
      m.addTo(camada);
      g.forEach(function (x) { marcas[x.id] = m; });
    });
    $('#mp-qtd').textContent = vistos.toLocaleString('pt-BR') + ' registros em ' + n.toLocaleString('pt-BR') + ' pontos do mapa';
    lista(); semLocal();
  }

  function bloco(id, extra) {
    var l = D.lugares[id], L = doLugar(id);
    return '<details class="mp-pag"><summary>' + esc(l.nome) + ' <small>· ' + L.length + (L.length === 1 ? ' registro' : ' registros') + (extra || '') + (l.aprox ? ' · local aproximado, pelo bairro' : '') + '</small></summary><button type="button" class="mp-onde" data-id="' + esc(id) + '">Mostrar no mapa</button>' + cartoes(L) + '</details>';
  }
  function lista() {
    var el = $('#mp-lista');
    if (!FOCO) {
      el.innerHTML = '<h2>Comece pela sua rua</h2><p class="mp-sub">Use a busca lá em cima ou toque num ponto do mapa.</p><h3>Bairros com mais registros</h3>' +
        bairrosTop().map(function (b) { return '<div><button type="button" class="mp-onde" data-bairro="' + esc(b[0]) + '">' + esc(b[0]) + '</button> <small>' + b[1] + '</small></div>'; }).join('');
      return;
    }
    var ids = Object.keys(D.lugares).filter(function (id) { return doLugar(id).length; }), aqui, perto = [], h;
    if (FOCO.tipo === 'bairro') {
      aqui = ids.filter(function (id) { return D.lugares[id].bairro === FOCO.nome; });
    } else {
      aqui = ids.filter(function (id) { return id === FOCO.id || D.lugares[id].rua === FOCO.id; });
      perto = ids.filter(function (id) { return aqui.indexOf(id) < 0 && !D.lugares[id].aprox; }).map(function (id) { return [id, dist(FOCO, D.lugares[id])]; })
        .filter(function (x) { return x[1] <= 400; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, 25);
    }
    aqui.sort(function (a, b) { return doLugar(b).length - doLugar(a).length; });
    var q = aqui.reduce(function (a, id) { return a + doLugar(id).length; }, 0);
    h = '<h2>' + esc(FOCO.nome) + '</h2><p class="mp-sub">' + (FOCO.tipo === 'bairro' ? 'Bairro' : esc(FOCO.bairro || 'Cruzeiro')) + ' · ' + (q ? q + (q === 1 ? ' registro' : ' registros') : 'nenhum registro com esses filtros') + '</p>';
    if (!q) h += '<p>Nenhum texto oficial cita ' + (FOCO.tipo === 'bairro' ? 'este bairro' : 'este lugar') + (filtrado() ? ' com os filtros escolhidos' : '') + '. Pode haver serviço feito aqui dentro de contratos para "diversas ruas", que não dizem quais. <a href="#sem-local">Ver esses contratos</a></p>';
    if (aqui.length === 1) h += cabecaAprox(aqui[0]) + cartoes(doLugar(aqui[0])); else h += aqui.map(function (id) { return bloco(id); }).join('');
    if (perto.length) h += '<h3>Perto daqui, até 400 metros</h3>' + perto.map(function (p) { return bloco(p[0], ' · a ' + Math.max(10, Math.round(p[1] / 10) * 10) + ' m'); }).join('');
    if (FOCO.tipo !== 'bairro' && FOCO.bairro) h += '<p><button type="button" class="mp-onde" data-bairro="' + esc(FOCO.bairro) + '">Ver tudo do bairro ' + esc(FOCO.bairro) + '</button></p>';
    el.innerHTML = h; el.scrollTop = 0;
  }
  function cabecaAprox(id) { return D.lugares[id].aprox ? '<p><span class="mp-aprox">Local aproximado, pelo bairro</span></p>' : ''; }
  function filtrado() { return $('#mp-ano').value || $('#mp-org').value || ORDEM.some(function (t) { return !LIGADO[t]; }); }
  function bairrosTop() {
    var c = {};
    Object.keys(D.lugares).forEach(function (id) { var b = D.lugares[id].bairro; if (b) c[b] = (c[b] || 0) + doLugar(id).length; });
    return Object.keys(c).map(function (b) { return [b, c[b]]; }).filter(function (x) { return x[1]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10);
  }

  function semLocal() {
    var S = D.sem_local.filter(passa);
    $('#mp-sem').innerHTML = S.slice(0, SEM).map(function (x) { return '<div class="em-card">' + cartao(x).replace('class="mp-it"', 'class="mp-it" style="border:0;padding:0"') + '</div>'; }).join('') || '<p>Nada com esses filtros.</p>';
    $('#mp-sem-mais').hidden = S.length <= SEM; $('#mp-sem-mais').textContent = 'Ver mais (' + (S.length - SEM).toLocaleString('pt-BR') + ' restantes)';
  }

  // ---- busca
  var realce;
  function focar(f, rolar) {
    FOCO = f; $('#mp-q').value = f.nome; fechar();
    var u = new URL(location.href); u.searchParams.delete('v'); u.searchParams.set('busca', f.nome + (f.bairro && f.tipo !== 'bairro' ? ', ' + f.bairro : ''));
    try { history.replaceState(null, '', u.pathname + u.search); } catch (e) { /* sem histórico */ }
    mapa.closePopup();
    if (realce) mapa.removeLayer(realce);
    realce = L.circle([f.lat, f.lon], { radius: f.tipo === 'bairro' ? 450 : 90, color: '#237A16', weight: 3, fillOpacity: .08, interactive: false }).addTo(mapa);
    mapa.setView([f.lat, f.lon], f.tipo === 'bairro' ? 15 : 17);
    lista();
    if (rolar) $('#mp-qtd').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  function procurar(q) {
    var alvo = chave(q.replace(/,.*$/, '').replace(/\s+\d+\s*$/, '')), bairro = chave((q.split(',')[1] || '').replace(/\d+/g, '')), P = alvo.split(' ').filter(Boolean);
    if (!P.length) return [];
    return INDICE.map(function (x) {
      if (!P.every(function (p) { return (' ' + x.k).indexOf(' ' + p) >= 0; })) return null;
      var n = x.k === alvo ? 0 : x.k.indexOf(alvo) === 0 ? 1 : (' ' + x.k).indexOf(' ' + alvo) >= 0 ? 2 : 3;
      if (bairro && chave(x.bairro).indexOf(bairro) < 0) n += 1;
      return [n + (x.tipo === 'bairro' ? -.5 : 0) + x.k.length / 1000, x];
    }).filter(Boolean).sort(function (a, b) { return a[0] - b[0]; }).slice(0, 8).map(function (x) { return x[1]; });
  }
  var sug = [], marcado = -1;
  function fechar() { $('#mp-sug').hidden = true; $('#mp-q').setAttribute('aria-expanded', 'false'); $('#mp-q').removeAttribute('aria-activedescendant'); marcado = -1; }
  function sugerir() {
    if (!D) return;
    var q = $('#mp-q').value;
    sug = q.trim().length > 1 ? procurar(q) : []; marcado = -1;
    var el = $('#mp-sug');
    if (q.trim().length < 2) { fechar(); return; }
    el.innerHTML = sug.map(function (x, i) { return '<li role="option" id="mp-s' + i + '" data-i="' + i + '" aria-selected="false">' + esc(x.nome) + '<small>' + esc(x.tipo === 'bairro' ? 'Bairro' : x.bairro || 'Cruzeiro') + '</small></li>'; }).join('') || '<li aria-disabled="true">Não achei esse nome. Tente só uma parte dele.</li>';
    el.hidden = false; $('#mp-q').setAttribute('aria-expanded', 'true');
  }

  function iniciar(d) {
    D = d;
    D.itens.forEach(function (x) { x.l.forEach(function (id) { (POR[id] = POR[id] || []).push(x); }); });
    INDICE = D.bairros.map(function (b) { return { tipo: 'bairro', nome: b[0], bairro: b[0], lat: b[1], lon: b[2], k: chave(b[0]) }; })
      .concat(D.ruas.map(function (r) { return { tipo: 'rua', nome: r[0], bairro: r[1], lat: r[2], lon: r[3], id: r[4], k: chave(r[0]) }; }));
    Object.keys(D.lugares).forEach(function (id) { var l = D.lugares[id]; if (/escola|saude|praca/.test(l.tipo)) INDICE.push({ tipo: l.tipo, nome: l.nome, bairro: l.bairro || '', lat: l.lat, lon: l.lon, id: id, k: chave(l.nome) }); });
    var anos = {}; D.itens.concat(D.sem_local).forEach(function (x) { if (x.ano) anos[x.ano] = 1; });
    $('#mp-ano').innerHTML += Object.keys(anos).sort().reverse().map(function (a) { return '<option>' + a + '</option>'; }).join('');
    $('#mp-tipos').innerHTML = ORDEM.map(function (t) { return '<button type="button" aria-pressed="true" data-t="' + t + '" style="--c:' + TIPOS[t].c + '"><i></i>' + TIPOS[t].r + '</button>'; }).join('');
    $('#mp-atual').textContent = 'Atualizado em ' + new Date(D.atualizado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + '.';

    mapa = L.map('mp-mapa', { scrollWheelZoom: false }).setView([-22.5735, -44.961], 14);
    mapa.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener">Leaflet</a>');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>' }).addTo(mapa);
    camada = L.layerGroup().addTo(mapa);
    desenhar();

    $('#mp-tipos').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var t = b.getAttribute('data-t'); LIGADO[t] = !LIGADO[t]; b.setAttribute('aria-pressed', LIGADO[t] ? 'true' : 'false'); SEM = 10; desenhar();
    });
    ['#mp-ano', '#mp-org'].forEach(function (s) { $(s).addEventListener('change', function () { SEM = 10; desenhar(); }); });
    $('#mp-sem-mais').addEventListener('click', function () { SEM += 20; semLocal(); });
    $('#mp-lista').addEventListener('click', function (e) {
      var b = e.target.closest('.mp-onde'); if (!b) return;
      if (b.dataset.bairro) { var x = INDICE.filter(function (i) { return i.tipo === 'bairro' && i.nome === b.dataset.bairro; })[0]; if (x) focar(x, true); return; }
      var m = marcas[b.dataset.id]; if (m) { mapa.setView(m.getLatLng(), 18); m.openPopup(); $('#mp-mapa').scrollIntoView({ block: 'center' }); }
    });
    var q = $('#mp-q');
    q.addEventListener('input', sugerir);
    q.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { fechar(); return; }
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !sug.length) return;
      e.preventDefault(); marcado = (marcado + (e.key === 'ArrowDown' ? 1 : -1) + sug.length) % sug.length;
      document.querySelectorAll('#mp-sug li').forEach(function (li, i) { li.setAttribute('aria-selected', i === marcado ? 'true' : 'false'); if (i === marcado) li.scrollIntoView({ block: 'nearest' }); });
      q.setAttribute('aria-activedescendant', 'mp-s' + marcado);
    });
    $('#mp-sug').addEventListener('mousedown', function (e) { e.preventDefault(); });
    $('#mp-sug').addEventListener('click', function (e) { var li = e.target.closest('[data-i]'); if (li) { q.blur(); focar(sug[+li.dataset.i], true); } });
    q.addEventListener('blur', fechar);
    $('#mp-form').addEventListener('submit', function (e) { e.preventDefault(); var x = sug[marcado] || procurar(q.value)[0]; if (x) { q.blur(); focar(x, true); } else sugerir(); });
    var ini = new URLSearchParams(location.search).get('busca');
    if (ini) { var x = procurar(ini)[0]; if (x) focar(x, false); }
  }
  fetch('dados/mapa.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(iniciar)
    .catch(function (e) { $('#mp-qtd').textContent = 'Não foi possível carregar o mapa agora. Tente de novo em instantes.'; if (window.console) console.error(e); });
})();
