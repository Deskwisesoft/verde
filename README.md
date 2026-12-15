# Verde — app de plantas (PWA)

Identificação por foto (Pl@ntNet), diagnóstico de doenças, guia de cuidados, lista de plantas e lembretes de rega. Custo mensal: zero.

## Correr neste PC
    cd plantas-app
    python -m http.server 8080
Abrir http://localhost:8080 no navegador. (Câmara/service worker funcionam em localhost.)

## Chave Pl@ntNet
Criar conta grátis em https://my.plantnet.org, copiar a chave e colá-la em Definições.

Na conta Pl@ntNet (my.plantnet.org → definições da chave/API), acrescentar aos **domínios autorizados**
`localhost` e o endereço onde a app for publicada (ex.: `utilizador.github.io`). Sem isto o navegador
recebe erro 403 ou de CORS.

## Usar no telemóvel (grátis)
Publicar a pasta em GitHub Pages ou Cloudflare Pages (HTTPS é necessário para câmara e instalação).
No telemóvel: abrir o link, "Adicionar ao ecrã principal".

## Notas
- Dados guardados só no dispositivo (exportar cópia nas Definições).
- Lembretes: exportar .ics e importar no calendário (avisa com a app fechada).
- care.js tem os cuidados por género; editável.
- Diagnóstico de doenças (separador Saúde): usa a API de doenças do Pl@ntNet, com a mesma chave e quota.
  Resultados por código EPPO, com link para gd.eppo.int. Lista de doenças ainda limitada. Pode guardar-se no histórico de cada planta.
- Atualizações: o service worker vai primeiro à rede, por isso a app instalada apanha as alterações sozinha.
  Offline usa a última cópia guardada.
