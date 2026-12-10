# Grimório TCG

Organizador de cartas com foco em Magic e compras em lojas brasileiras. Com execução local ou publicação na Vercel, usando Neon/Postgres para manter os dados online. Veja [DEPLOY.md](DEPLOY.md) para publicar e instalar no celular.

## Rodar

Requer Node.js 22. Instale as dependências e gere os ícones antes da primeira execução.

```sh
npm install
npm run build
npm start
```

Abra http://localhost:3000 e crie sua conta. Não há conta ou dados fictícios pré-carregados.

```sh
npm test
```

## Funcionalidades

- Cadastro e login com senha derivada usando scrypt e sessão em cookie HttpOnly.
- Dados separados por usuário: arquivo `data/db.json` no desenvolvimento local ou Neon/Postgres na Vercel.
- Coleção, wishlist e lista de compras com quantidade, edição, idioma, estado, acabamento, prioridade e preço alvo.
- Busca no catálogo Magic/Scryfall com seleção de edição; cadastro manual de Pokémon, Yu-Gi-Oh! e outros jogos.
- Ofertas manuais com nome da loja, cidade/evento, estoque, valor unitário em BRL, link e data do registro.
- Menor oferta e média aritmética das ofertas cadastradas para cada item; totais sem frete.
- Modo evento: botão “Comprei 1” transfere uma cópia à coleção, preservando a quantidade ainda desejada.
- Exportação dos seus dados para JSON.
- PWA com manifesto e service worker. Última lista disponível para leitura offline durante a mesma sessão do navegador, após carregamento online. Escritas exigem conexão. O snapshot usa sessionStorage e é apagado ao sair; não garante disponibilidade após fechar o navegador.

## Preços e fontes

A integração automática com LigaMagic e lojas brasileiras **ainda não está implementada**. Cadastre ofertas reais com seus links no detalhe da carta. Nenhum valor é inventado, convertido de USD ou apresentado como cotação brasileira automática.

A “média das ofertas” é a média simples das cotações inseridas por você para aquele item, incluindo registros antigos. Não representa todo o mercado e não considera frete. Verifique a data, o estoque e o preço na loja. Registros não têm expiração automática; remova ofertas vencidas para evitar distorções. Evite cadastrar a mesma oferta duas vezes. As ofertas se referem à combinação de edição, idioma, condição e acabamento do item.

O servidor consulta `https://api.scryfall.com/cards/search`, limita a frequência das chamadas e mantém cache de buscas por 24h. O catálogo retorna até 24 resultados por consulta; refine com a sintaxe Scryfall, por exemplo `Sol Ring set:cmm`. Uma integração de preços brasileiros deverá usar uma API/feed autorizado ou acordo com fornecedores. Não há scraping configurado.

## Usar no celular

Para testar na mesma rede, configure `HOST=0.0.0.0` antes de iniciar e abra o IP do computador na porta 3000. Acesso HTTP por IP permite testar a interface; a instalação PWA e o funcionamento do service worker exigem HTTPS (exceto em localhost). Não há necessidade de aplicativo de loja.

Em um futuro ambiente HTTPS: no Android, use “Instalar app” no navegador; no iPhone, abra no Safari e escolha Compartilhar → Adicionar à Tela de Início. A instalação é gerenciada pelo navegador e pode variar conforme a plataforma. O manifesto inclui ícones PNG para Android e um ícone específico para a tela inicial do iOS.

## Configuração

| Variável | Padrão | Uso |
| --- | --- | --- |
| `PORT` | `3000` | Porta HTTP |
| `HOST` | `127.0.0.1` | Interface de rede |
| `DATA_FILE` | `data/db.json` | Caminho do banco JSON |
| `COOKIE_SECURE` | `false` | Defina `true` quando servido por HTTPS |

## Limites desta versão

Desenvolvimento local, com um único processo Node e persistência JSON com fila de escrita e substituição atômica. Faça backup privado de `data/db.json`: contém contas, hashes de senha, sessões e listas. Não execute múltiplas instâncias contra o mesmo arquivo. Para publicação e uso amplo: migrar para banco transacional, configurar HTTPS, recuperação/verificação de e-mail e políticas de backup. Não existe recuperação de senha nesta versão.

Os testes cobrem autenticação, separação de dados, validação de ofertas, compras parciais, concorrência de compras e persistência após reinício. As chamadas externas e a instalação no celular dependem da rede e do navegador e não são cobertas pelos testes automatizados.

## Pastas por deck

Crie pastas como Krenko ou Commander em qualquer aba. As pastas pertencem à sua conta e são compartilhadas entre compras, wishlist, coleção e modo evento; o filtro escolhido acompanha a navegação. Cada registro de carta pertence a uma pasta ou a Sem pasta. Escolha a pasta ao adicionar ou nos detalhes da carta. Ao comprar uma cópia, a coleção mantém sua pasta, sem misturar cópias de decks diferentes. Excluir uma pasta mantém as cartas e ofertas, mantendo-as em Todas as cartas. A exportação JSON e a leitura offline da sessão incluem as pastas.

A opção Pastas abre uma galeria de decks com banners; Todas as cartas mantém também os registros não atribuídos a decks. Em Nova pasta ou Editar pasta / banner, busque uma carta no catálogo Magic ou escolha uma imagem das suas listas. O banner é salvo com a pasta, não adiciona cartas à lista e permanece mesmo se a carta original for removida. Você pode remover ou trocar a capa a qualquer momento.

## Publicação online

A configuração de deploy e importação opcional de contas/listas locais está em [DEPLOY.md](DEPLOY.md). O cadastro em produção exige um banco Neon inicializado e a variável DATABASE_URL. A API não usa arquivos temporários na Vercel. Os cookies de produção são Secure e o limite de tentativas de login é persistente. A configuração não inclui APIs pagas de preços.

Pastas pertencem à Lista de compras, Wishlist ou Minha coleção. Use “Adicionar a outra lista” na pasta ou nos detalhes da carta para copiar sem remover o original, escolhendo uma pasta existente ou criando outra. O modo evento usa as pastas da lista de compras. Marcar uma compra envia a cópia para a coleção sem transportar a pasta de compras.

Importação: use Importar no topo, cole texto ou selecione TXT, CSV/TSV ou JSON. Revise a prévia e confirme o destino; até 1000 registros por lote. Texto aceita `1x Sol Ring (cmm) 410 *F* {pt} [Ramp] ^Buy,#0066ff^`. CSV reconhece cabeçalhos em português e inglês, incluindo ManaBox. LigaMagic: use lista de deck em texto com quantidade e nome, não código interno de produto. As linhas inválidas só são ignoradas com sua escolha explícita. Nenhum link de site é consultado.

Exportação: pasta aberta, aba inteira ou todas as listas em texto simples, detalhado, CSV ou JSON, com prévia, cópia e download. O JSON contém pastas e ofertas como backup; a importação atual restaura somente cartas para o destino escolhido. Categorias e color tags são preservadas como metadados e podem ser buscadas na lista.

Seleção múltipla: use Selecionar ou segure uma carta por meio segundo no celular. A barra flutuante permite organizar, copiar, mover, marcar todas as cópias como compradas, excluir com confirmação ou exportar apenas as selecionadas. O limite é de 200 registros; Selecionar visíveis respeita a aba, pasta e filtros. Rolar cancela o gesto de segurar.

A importação Magic agora completa imagens e edições usando correspondências exatas do Scryfall em lotes, em português e inglês. Sem uma edição na lista, a impressão é marcada como referência na prévia e nos detalhes. Versões especificadas são respeitadas; falhas são sinalizadas e precisam de ciência explícita para importar incompletas. Para reparar cartas antigas sem duplicar registros: Selecionar → Organizar → Completar imagens e edições. Quantidades, pastas e ofertas são preservadas.
