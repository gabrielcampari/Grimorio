# Publicar o Grimório na Vercel

O projeto usa frontend estático em `public/` e uma função Node em `api/index.js`. A API mantém as mesmas rotas, como `/api/register`, `/api/data` e `/api/folders`. A publicação depende de configurar um banco Neon; sem ele, a API retorna erro em vez de salvar contas em arquivos temporários.

## Configuração inicial

1. Na Vercel, importe `gabrielcampari/Grimorio`. Framework: **Other**. Diretório raiz: raiz do repositório. Build: `npm run build`. Output: `public`. Node: **22.x**. As configurações já estão em `vercel.json`.
2. Crie um banco Neon no plano gratuito, pela integração Storage da Vercel ou na conta Neon, e conecte-o ao projeto. Não ative upgrades pagos. Os limites e termos dos planos gratuitos são os dos fornecedores.
3. Configure `DATABASE_URL` no ambiente **Production** com a conexão Neon. Nunca use prefixos `PUBLIC_` ou `VITE_`. Para testes e Preview, use um banco/branch separado, não o banco de produção.
4. Inicialize o banco executando `server/schema.sql` no SQL Editor do Neon e inserindo o estado inicial, ou localmente: copie `.env.example` para `.env`, preencha a conexão e execute `npm run db:setup`. O comando preserva bancos já inicializados.
5. Publique na Vercel. O HTTPS fornecido pela plataforma permite o uso no celular e cookies Secure. O frontend pode ser público; cada pessoa cria sua própria conta no Grimório. Não habilite Vercel Authentication na URL de produção se quiser permitir o acesso dessas pessoas.

O plugin Vercel conectado ao Codex permite criar o projeto, publicar e acompanhar a build. O Neon também precisa estar conectado ou configurado no projeto para concluir a publicação funcional.

## Levar os dados locais

Para manter sua conta, cartas, ofertas e pastas, primeiro faça um backup privado de `data/db.json`. Com a conexão do banco definida em `.env`, execute:

```sh
npm run db:setup
npm run db:import -- data/db.json --confirm
```

A importação exige um banco de destino vazio e não o sobrescreve. As sessões antigas não são importadas; entre no site com seu e-mail e senha atuais. Dados pessoais, senhas derivadas e conexões de banco não entram no Git nem no upload do projeto. Um deploy sozinho não migra dados locais.

## Instalar no celular

- Android/Chrome: abra o endereço HTTPS de produção e escolha **Instalar app** ou **Adicionar à tela inicial**.
- iPhone/Safari: **Compartilhar → Adicionar à Tela de Início → Adicionar**.

O manifesto inclui ícones PNG de 192/512 pixels e o iPhone usa o ícone de 180 pixels. O build gera esses ícones a partir do SVG original. O app abre sem a interface normal do navegador quando o sistema suporta o modo standalone. A instalação é gerenciada pelo navegador; não há APK nem publicação em loja de aplicativos. A escrita exige conexão e a leitura offline continua limitada ao snapshot da mesma sessão.

## Validação após publicar

Confirme a página inicial, `/manifest.webmanifest`, `/sw.js`, os ícones, cadastro/login de uma conta de teste e persistência após nova execução da função. Teste duas contas para verificar isolamento. Após importar seus dados, confira pastas, banners, cartas e ofertas. Não considere o deploy concluído somente porque o HTML abriu.

## Persistência e limites desta primeira publicação

O Postgres armazena um estado JSON versionado. As escritas usam comparação de revisão e tentativas limitadas, evitando sobrescrever mudanças simultâneas entre instâncias serverless. O armazenamento local permanece disponível para desenvolvimento. O banco não é criado durante requests; inicialize-o antes de liberar o cadastro.

Esse modelo atende grupos pequenos. Instalações maiores devem separar usuários, sessões, cartas, ofertas e pastas em tabelas com índices e consultas por usuário. O limite de tentativas de login/cadastro é persistido, com chaves derivadas do IP e do e-mail. A API continua validando a propriedade de cada registro. Recuperação de senha e verificação de e-mail não estão implementadas.

Fontes: [Node na Vercel](https://vercel.com/docs/functions/runtimes/node-js), [armazenamento integrado](https://vercel.com/docs/marketplace-storage), [driver Neon](https://neon.com/docs/serverless/serverless-driver).

## Branches e publicação

`main` é a branch de desenvolvimento. `production` é a branch rastreada pelo ambiente Production da Vercel. Os pushes em `main` e `dev` não disparam deploy automático; `production` publica o site usando as variáveis de Production e o banco persistente existente.

Para publicar alterações testadas:

```powershell
git switch main
npm test
npm run build
git push origin main
git switch production
git merge --ff-only main
git push origin production
git switch main
```

Confira o deployment READY na Vercel e teste o site após o push. Não copie as credenciais do banco de produção para o repositório. As pastas antigas são separadas por lista automaticamente, preservando cartas e banners.
