/* Saneamento: um mapa por aba. Dados em dados/mapa-saneamento.json; valores das obras em dados/saae-obras.json. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var brl = function (v) { return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
  var D, OBRAS = {}, mapa, camada, aba, ligadas = {}, marcas = [];
  function json(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

  function cor(k) { return aba.camadas.filter(function (c) { return c[0] === k; })[0]; }
  function balao(i) {
    var h = '<h3>' + esc(i.nome) + '</h3><p><small>' + esc(cor(i.c)[1]) + '</small></p>' + i.linhas.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('');
    var o = OBRAS[i.obra];
    if (o) {
      var pago = 0, ult = '';
      o.partes.forEach(function (p) { pago += p.pago_total || 0; if (p.ultimo_pagamento > ult) ult = p.ultimo_pagamento; });
      h += '<p>Já pago em contratos da obra: <b>' + brl(pago) + '</b>' + (ult ? '<br><small>Último pagamento: ' + ult.split('-').reverse().join('/') + '</small>' : '') + '</p><p><a href="saae.html#obras">Ver os contratos</a></p>';
    }
    return h + (i.nota ? '<p class="mp-nota"><b>Nota do Observatório:</b> ' + esc(i.nota) + '</p>' : '');
  }
  function cartoes(O) {
    var dt = function (d) { return d.split('-').reverse().join('/'); }, mi = function (v) { return 'R$ ' + (v / 1e6).toFixed(2).replace('.', ',') + ' mi'; };
    $('#sn-obras').innerHTML = O.map(function (o) {
      var pago = 0, vigor = 0, ult = '', fim = '';
      o.partes.forEach(function (p) {
        pago += p.pago_total || 0; if (p.ultimo_pagamento > ult) ult = p.ultimo_pagamento;
        if (!p.encerrado) p.contratos.forEach(function (c) { vigor += c.valor; if (c.fim > fim) fim = c.fim; });
      });
      return '<article class="obra"><p class="pub-meta">SAAE</p><h3>' + esc(o.nome) + '</h3><p>' + esc(o.resumo) + '</p><dl class="obra-num"><div><dt>Já pago</dt><dd>' + mi(pago) + '</dd></div><div><dt>Contratos atuais</dt><dd>' + mi(vigor) + '</dd></div><div><dt>Último pagamento</dt><dd>' + dt(ult) + '</dd></div><div><dt>Prazo mais longo</dt><dd>' + dt(fim) + '</dd></div></dl><p><a href="saae.html#obras">Ver contratos e pagamentos</a></p></article>';
    }).join('');
  }
  /* Área de cada ETA, riscada com a cor da estação. */
  function areas(E) {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), G = {};
    s.setAttribute('width', 0); s.setAttribute('height', 0); s.setAttribute('aria-hidden', 'true'); s.style.position = 'absolute';
    s.innerHTML = '<defs>' + E.map(function (e, n) { return '<pattern id="hx-' + e.k + '" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(' + [45, 135, 90][n] + ')"><rect width="9" height="9" fill="' + e.cor + '" fill-opacity=".1"/><rect width="2.4" height="9" fill="' + e.cor + '" fill-opacity=".6"/></pattern>'; }).join('') + '</defs>';
    document.body.appendChild(s);
    E.forEach(function (e) {
      G[e.k] = L.geoJSON(e.geo, { style: { color: e.cor, weight: 2, dashArray: e.k === 'eta05' ? '6 5' : null, fillColor: 'url(#hx-' + e.k + ')', fillOpacity: 1 } })
        .bindPopup('<h3>' + esc(e.nome) + '</h3><p><b>De onde vem a água:</b> ' + esc(e.agua) + '</p><p>' + esc(e.bairros) + '</p>', { maxWidth: 260, maxHeight: 240 }).addTo(mapa);
    });
    $('#sn-etas').innerHTML = E.map(function (e, n) {
      return '<article style="--c:' + e.cor + '"><h4><i style="background:repeating-linear-gradient(' + [45, 135, 90][n] + 'deg,' + e.cor + ' 0 2px,transparent 2px 6px)"></i>' + esc(e.nome) + '</h4><p><b>Água:</b> ' + esc(e.agua) + '</p><p>' + esc(e.bairros) + '.</p><button type="button" data-k="' + e.k + '">Ver no mapa</button></article>';
    }).join('');
    $('#sn-etas').addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      mapa.fitBounds(G[b.dataset.k].getBounds().pad(0.05)); $('#sn-mapa').scrollIntoView({ block: 'center' });
    });
  }
  function pin(c, k) { return '<span class="sn-pin' + (k === 'obra' ? ' obra' : '') + '" style="--c:' + c + '"></span>'; }

  function desenhar(enquadrar) {
    var L_ = D.itens.filter(function (i) { return i.aba === aba.k && ligadas[i.c]; });
    camada.clearLayers(); marcas = [];
    L_.forEach(function (i, n) {
      var m = L.marker([i.lat, i.lon], { title: i.nome, alt: i.nome, icon: L.divIcon({ html: pin(cor(i.c)[2], i.c), className: '', iconSize: i.c === 'obra' ? [22, 22] : [18, 18], iconAnchor: i.c === 'obra' ? [11, 11] : [9 - (i.dx || 0), 9], popupAnchor: [i.dx || 0, -8] }) });
      m.bindPopup(function () { return balao(i); }, { maxWidth: Math.min(300, mapa.getSize().x - 110), autoPanPaddingTopLeft: [50, 12] });
      m.addTo(camada); marcas[n] = m;
    });
    $('#sn-lista').innerHTML = L_.map(function (i, n) {
      return '<button type="button" data-n="' + n + '">' + pin(cor(i.c)[2], '') + '<span>' + esc(i.nome) + '<small>' + esc(cor(i.c)[1]) + '</small></span></button>';
    }).join('') || '<p>Ligue pelo menos um item acima.</p>';
    // Na drenagem, a vista abre na cidade; os poucos pontos da serra ficam a um toque de distância.
    var V = aba.k === 'drenagem' ? L_.filter(function (i) { return i.lat < -22.545; }) : L_;
    if (enquadrar && V.length) mapa.fitBounds(L.latLngBounds(V.map(function (i) { return [i.lat, i.lon]; })).pad(0.08), { maxZoom: 15 });
  }

  function abrir(k, historico) {
    aba = D.abas.filter(function (a) { return a.k === k; })[0] || D.abas[0];
    ligadas = {}; aba.camadas.forEach(function (c) { ligadas[c[0]] = true; });
    document.querySelectorAll('#sn-abas button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.k === aba.k)); });
    $('#sn-texto').textContent = aba.texto;
    $('#sn-tipos').innerHTML = aba.camadas.map(function (c) {
      var n = D.itens.filter(function (i) { return i.aba === aba.k && i.c === c[0]; }).length;
      return '<button type="button" aria-pressed="true" data-t="' + c[0] + '" style="--c:' + c[2] + '"><i></i>' + esc(c[1]) + ' ' + n + '</button>';
    }).join('');
    desenhar(true);
    if (historico) history.replaceState(null, '', '?aba=' + aba.k);
  }

  Promise.all([json('dados/mapa-saneamento.json'), json('dados/saae-obras.json').catch(function () { return []; })]).then(function (r) {
    D = r[0]; D.abas = D.abas.filter(function (a) { return a.no_ar; });
    (Array.isArray(r[1]) ? r[1] : r[1].obras || []).forEach(function (o) { OBRAS[o.id] = o; });
    if ($('#sn-obras')) cartoes(Object.keys(OBRAS).map(function (id) { return OBRAS[id]; }));
    mapa = L.map('sn-mapa', { scrollWheelZoom: false, dragging: !L.Browser.mobile });
    mapa.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener">Leaflet</a>');
    (window.__mapaBase ? window.__mapaBase() : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>' })).addTo(mapa);
    camada = L.layerGroup().addTo(mapa);
    $('#sn-dica').hidden = !L.Browser.mobile;
    mapa.on('popupopen zoomstart', function () { if (aba) $('#sn-dica').hidden = true; });
    $('#sn-data').textContent = D.consulta;
    $('#sn-abas').innerHTML = D.abas.map(function (a) { return '<button type="button" role="tab" data-k="' + a.k + '">' + esc(a.nome) + '</button>'; }).join('');
    $('#sn-abas').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) abrir(b.dataset.k, true); });
    $('#sn-tipos').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      ligadas[b.dataset.t] = !ligadas[b.dataset.t]; b.setAttribute('aria-pressed', String(ligadas[b.dataset.t])); desenhar();
    });
    $('#sn-lista').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var m = marcas[+b.dataset.n]; $('#sn-mapa').scrollIntoView({ block: 'nearest' });
      mapa.setView(m.getLatLng(), 15, { animate: false }); m.openPopup();
    });
    mapa.setView([-22.576, -44.96], 13);
    abrir(new URLSearchParams(location.search).get('aba'));
    if ($('#sn-etas')) json('dados/mapa-etas.json').then(areas).catch(function (e) { console.error(e); });
  }).catch(function (e) { console.error(e); $('#sn-texto').textContent = 'Não foi possível carregar o mapa. Tente de novo em instantes.'; });
})();
