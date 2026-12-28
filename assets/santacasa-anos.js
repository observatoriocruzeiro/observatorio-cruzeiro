// Painéis com escolha de ano. Valores em R$ milhões.
(function () {
  var f = function (v) { return 'R$ ' + v.toFixed(1).replace('.', ',') + ' mi'; };
  function painel(id, nomes, dados, rotulo) {
    var box = document.getElementById(id); if (!box) return;
    var anos = Object.keys(dados).sort(), sel = box.querySelector('select');
    sel.innerHTML = anos.slice().reverse().map(function (a) { return '<option value="' + a + '">' + a + (a === '2026' ? ' (até outubro)' : '') + '</option>'; }).join('');
    function mostra() {
      var d = dados[sel.value], tot = d.reduce(function (a, v) { return a + (v || 0); }, 0), mx = Math.max.apply(null, d);
      box.querySelector('.sc-tot').innerHTML = rotulo + ' <b>' + f(tot) + '</b>';
      box.querySelector('.sc-linhas').innerHTML = nomes.map(function (n, i) {
        if (!d[i]) return '';
        return '<div class="barra-linha" style="grid-template-columns:minmax(0,34%) minmax(40px,1fr) 84px"><span>' + n + '</span><span class="bl-trilho"><span class="bl-barra" style="width:' + (100 * d[i] / mx).toFixed(1) + '%"></span></span><span class="bl-val">' + (d[i] < 0.05 ? 'R$ ' + Math.round(d[i] * 1000) + ' mil' : f(d[i])) + '</span></div>';
      }).join('');
    }
    sel.addEventListener('change', mostra); mostra();
    box.querySelector('.tabela-box').innerHTML = '<table class="tabela"><thead><tr><th>Ano</th>' + nomes.map(function (n) { return '<th>' + n + '</th>'; }).join('') + '<th>Total</th></tr></thead><tbody>' + anos.slice().reverse().map(function (a) {
      return '<tr><td>' + a + '</td>' + dados[a].map(function (v) { return '<td>' + (v ? v.toFixed(2).replace('.', ',') : '–') + '</td>'; }).join('') + '<td>' + dados[a].reduce(function (x, v) { return x + (v || 0); }, 0).toFixed(2).replace('.', ',') + '</td></tr>';
    }).join('') + '</tbody></table><p>Em R$ milhões.</p>';
  }
  painel('sc-origem', ['União', 'Prefeitura (recursos próprios)', 'Estado', 'Emendas', 'Fundos municipais e outras fontes'], {"2014": [7.234, 7.985, 0.0, 0.0, 0.0], "2015": [7.1, 6.875, 0.514, 0.0, 0.0], "2016": [7.663, 6.799, 0.945, 0.0, 0.0], "2017": [8.449, 9.119, 0.628, 0.0, 0.0], "2018": [9.045, 10.225, 1.309, 0.0, 0.0], "2019": [9.429, 12.267, 0.898, 0.09, 0.0], "2020": [14.527, 14.316, 2.595, 1.471, 0.25], "2021": [28.419, 17.841, 2.897, 0.0, 0.0], "2022": [15.009, 21.465, 10.756, 2.371, 0.0], "2023": [20.39, 24.599, 2.132, 0.362, 0.55], "2024": [21.701, 20.406, 12.46, 0.17, 0.0], "2025": [27.809, 20.561, 15.362, 0.378, 0.931], "2026": [27.591, 25.536, 10.4, 0.16, 2.051]}, 'Total pago:');
  painel('sc-destino', ['Funcionários próprios e encargos', 'Serviços contratados (médicos e outros)', 'Serviços médicos contratados', 'Outros serviços contratados', 'Materiais e medicamentos', 'Outras despesas e reservas para processos'], {"2017": [11.985, 11.769, 0, 0, 2.969, 1.096], "2018": [12.497, 11.773, 0, 0, 3.364, 1.704], "2019": [13.88, 14.06, 0, 0, 4.778, 2.558], "2020": [15.649, 16.63, 0, 0, 7.182, 2.719], "2021": [20.838, 21.78, 0, 0, 14.21, 3.765], "2022": [24.827, 27.876, 0, 0, 12.094, 3.455], "2023": [30.883, 33.439, 0, 0, 12.162, 9.073], "2024": [34.143, 0, 23.226, 16.576, 13.881, 15.916], "2025": [42.034, 0, 26.4502, 19.178, 14.989, 6.655]}, 'Total de despesas:');
})();
