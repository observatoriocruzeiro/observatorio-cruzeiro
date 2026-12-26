# observatorio-cruzeiro
Observatório Cidadão de Cruzeiro-SP: dados oficiais da Prefeitura, SAAE e Câmara, explicados para o morador.

## Como funciona
- `coletor/coletar.py` consulta a API do Portal da Transparência (GeoSiap) e grava `dados/prefeitura.json`, já somado e sem CPF. Confere o total com o total do próprio portal e para se não bater.
- `.github/workflows/pages.yml` roda o coletor todo dia às 5h17 (Brasília), guarda os dados e republica o site. Também dá para rodar à mão em Actions › "Coletar dados e publicar site" › Run workflow.
- `dados/notas.json` guarda as notas escritas à mão sobre contratos (sempre com a fonte).

Entidades no portal: 2 Prefeitura, 1 Câmara, 3 SAAE, 4 ESC.

## Mapa "O que tem na sua rua?"
- `coletor/mapa_lugares.py` monta `dados/mapa-lugares.json` (ruas e bairros do IBGE/CNEFE, praças do OpenStreetMap, escolas do INEP, saúde do CNES). Atualiza sozinho: saúde a cada 7 dias, o resto a cada 30.
- `coletor/mapa.py` lê o texto de licitações, contratos, emendas e empenhos, acha o lugar citado e grava `dados/mapa.json`. Roda todo dia no fim do `coletar.py`.
- Para remontar só o mapa, sem internet: `SO_MAPA=1 python3 coletor/mapa.py`. Para recarregar empenhos antigos: `python3 coletor/mapa.py 2019-2026`.
- Leaflet 1.9.4 (licença BSD-2) fica em `assets/leaflet/`.
