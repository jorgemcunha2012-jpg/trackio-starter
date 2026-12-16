# Trackio — instalação independente

Este repositório contém uma cópia do aplicativo Trackio para uma **nova operação**. O código é React/Vite no navegador, Cloudflare Worker na API, D1 para dados e Resend para e-mails. O banco começa sem compradores, pedidos, mensagens ou produtos da operação original. Nenhuma chave de produção acompanha o código.

O modelo de checkout da loja `monaco-premium` inclui o visual e o assunto usados na versão publicada em 12/12/2026. Ele é um exemplo específico: altere ou remova esse modelo e seu remetente antes de usar esse slug para outra loja. Os demais cadastros, identidade visual, domínio e migrações de catálogo são independentes; esta cópia não é um espelho exato da operação original.

Para configurar a operação com o Codex, siga o [guia de onboarding](ONBOARDING.md) e cole o [prompt inicial](PROMPT-CODEX.md) em uma conversa aberta na pasta do repositório.

## Rodar no Codex/localmente

Requisitos: Node.js 22.13+ e uma conta Cloudflare para publicar. No terminal do Codex:

```bash
npm ci
npm run setup:local
npx wrangler d1 migrations apply trackio-local --local
```

O instalador pergunta o e-mail e a senha do administrador master e cria `.dev.vars` com segredos **locais**. Esse arquivo é ignorado pelo Git. A senha precisa ter pelo menos 12 caracteres. Em dois terminais, execute:

```bash
npm run dev:api
npm run dev
```

Abra `http://127.0.0.1:8080/admin` e entre com as credenciais criadas. O painel do comprador fica em `http://127.0.0.1:8080/`. O banco local do Wrangler é separado do banco remoto. Para verificar o código:

```bash
npm test
npm run lint
npm run build
```

Se precisar recriar a instalação local, guarde o que for necessário e remova `.dev.vars` e o banco local do Wrangler antes de repetir o instalador. Não copie esses arquivos para Git.

## Preparar a operação

1. No painel master, cadastre uma loja e cada produto com o **código que o checkout envia** e o nome completo mostrado ao comprador. Uma conta pode ter mais de uma loja; uma loja pode ter vários produtos.
2. Escolha o domínio próprio do rastreamento e verifique um domínio de envio no Resend. O remetente (`EMAIL_FROM`) deve usar esse domínio. O Resend aceita o envio, mas não garante a caixa de entrada.
3. Configure o backend da loja ou do gateway para enviar os eventos assinados para a rota da loja. O navegador do comprador não deve guardar segredo HMAC. Use `/api/webhooks/checkout-started/{slug}` para checkout criado e `/api/webhooks/zuckpay/{slug}` para pagamento aprovado encaminhado. BravoPay e ClownPay têm rotas próprias; revise o contrato e teste com o gateway escolhido antes de ativar.
4. Faça uma compra de teste com e-mail seu. Confira no admin a sessão de checkout, o pedido, as mensagens e o estado aceito pelo Resend. Repita um webhook para verificar a deduplicação.

O Trackio considera o pagamento confirmado como início do prazo. No fluxo atual, envia a confirmação imediata, outra mensagem após 10 minutos e muda o pedido para “enviado” às 8h de Brasília do próximo dia útil, quando cria um código interno `BR` + 9 dígitos. A previsão é de cinco dias úteis; a entrega real **não** é marcada automaticamente. Esse código é interno, sem consulta a transportadora. Ajuste o fluxo para a logística da nova operação antes de aceitar pedidos reais.

A consulta do comprador aceita e-mail, telefone, CPF, número da ordem ou código de rastreio sem uma segunda verificação. Quem souber um desses identificadores pode ver dados de contato e status da compra. Revise essa decisão e a política de privacidade da nova operação antes de publicar o site para compradores.

## Publicar em Cloudflare Workers

1. Faça login com `npx wrangler login` na **conta Cloudflare do novo operador**.
2. Crie um banco próprio: `npx wrangler d1 create trackio-nova-operacao`. Copie o `database_id` retornado para `wrangler.jsonc` e ajuste `database_name` para o nome criado. O ID `local-trackio` no repositório é apenas para desenvolvimento.
3. Aplique as migrações no banco remoto: `npx wrangler d1 migrations apply trackio-nova-operacao --remote`. Elas criam as tabelas e uma loja base vazia chamada `principal`; não inserem produtos de outras operações.
4. Defina `APP_ORIGIN` como o domínio público da instalação e `EMAIL_FROM` como o remetente verificado. Configure os segredos do Worker com `npx wrangler secret put NOME_DA_VARIAVEL`. **Gere valores novos para produção**; não reutilize `.dev.vars` nem segredos de outra instalação. Os campos estão em `.env.example`.
5. Rode `npm run build` e `npx wrangler deploy`; associe o domínio e confira `GET /api/health`. O `wrangler.jsonc` inclui cron a cada cinco minutos para a fila de e-mails e para o envio das 8h. Confirme que o cron está ativo na conta Cloudflare.
6. Faça um teste assinado ponta a ponta antes de cadastrar webhooks reais. A URL de cada loja é exibida no painel de integração. Configure o segredo de **cada loja** no backend que assina os eventos e no Worker. Nunca o coloque no frontend ou no Git.

Variáveis principais: `ADMIN_EMAILS`, `ADMIN_PASSWORD_HASH`, `ADMIN_PASSWORD_SALT`, `SESSION_SECRET`, `JOBS_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_ORIGIN`, `CHECKOUT_WEBHOOK_SECRETS` (JSON com slug → segredo) e a variável específica do gateway. `ADMIN_PASSWORD_HASH` é PBKDF2-SHA256 com 100 mil iterações e `ADMIN_PASSWORD_SALT` é um salt aleatório. O instalador local mostra como os dois são gerados; o login de produção deve usar credenciais novas. `EMAIL_REPLY_TO` só deve ser preenchido com uma caixa que receba respostas.

## Limites da cópia

Esta cópia mantém algumas rotas legadas dos gateways e a lógica de prazo da instalação original; elas não ficam operacionais sem os segredos e os produtos da nova operação. Não há integração automática com transportadora. Mensagens com status `sent` significam aceitação pelo Resend, não leitura ou entrega na caixa do comprador. Não foi configurado domínio, remetente, gateway nem webhook de produção para esta cópia.

O código-fonte de produção original continua separado deste repositório. Não faça push de `.dev.vars`, `.env`, backups D1 ou exportações de clientes.
