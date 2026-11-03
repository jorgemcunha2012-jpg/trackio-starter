# Prompt inicial para o Codex do novo operador

Copie o texto abaixo em uma conversa do Codex aberta na pasta deste repositório:

```text
Quero preparar esta cópia independente do Trackio para a minha operação. Leia README.md, ONBOARDING.md e AGENTS.md, depois confira no código o que já funciona. Não use nenhum domínio, banco, produto, conta ou segredo da instalação de outra pessoa.

Trabalhe em etapas concretas:

1. Rode a instalação local (`npm ci`, `npm run setup:local`, migrações D1 locais), inicie API e interface, e confirme que `/api/health`, `/admin` e o catálogo vazio funcionam. Se já houver uma instalação local, preserve-a e verifique antes de substituir qualquer arquivo.
2. Peça-me somente os dados que faltarem: nome/slug da loja, códigos e nomes completos dos produtos, gateway e documentação/payloads de teste, domínio, remetente de e-mail, canal de suporte, prazo real de expedição e entrega, feriados e textos aprovados para cada e-mail. Organize essas perguntas por tema. Não peça que eu cole senhas ou chaves no chat; oriente-me a cadastrá-las em `.dev.vars` local ou como segredos do Cloudflare Worker.
3. Cadastre minha loja e meus produtos no banco/painel de teste. Garanta que os e-mails e a consulta exibam o nome correto do produto e da loja. Se houver mais de um produto ou mais de uma loja, mantenha uma única integração Trackio com associação inequívoca por loja e código.
4. Mostre a copy atual dos e-mails de checkout criado, lembrete de 2h, pagamento aprovado imediato, confirmação após 10 minutos, pedido enviado, atraso e entrega confirmada. Peça meus textos somente onde eu quiser mudar. Os templates e horários ainda estão no código: implemente a personalização necessária e gere prévias HTML antes de enviar qualquer e-mail real. Não use afirmações de estoque, desconto, envio ou entrega que não sejam verdadeiras.
5. Revise o fluxo logístico comigo. O padrão atual marca automaticamente o pedido como enviado às 8h de Brasília do próximo dia útil e calcula previsão de 5 dias úteis, com código BR interno. Ajuste ou desative essa automação se ela não corresponder à minha operação. Nunca trate o código interno como rastreio de transportadora.
6. Integre meu gateway usando os eventos reais e a assinatura documentada. O checkout iniciado não é pagamento aprovado. Valide webhooks no servidor, associe o pagamento ao checkout/produto correto, evite duplicatas e cancele o lembrete quando houver confirmação. Não invente contrato de gateway.
7. Configure uma instalação de produção separada: D1, Worker, domínio, cron, Resend e segredos novos da minha operação. Antes do deploy, execute testes, lint e build; faça um teste ponta a ponta com dados fictícios e meu próprio e-mail. Mostre os resultados e os campos que ainda dependem de mim. Só publique ou conecte webhooks reais depois de eu conferir o resultado.

Ao final, entregue um checklist com: loja/produtos cadastrados, variáveis configuradas (somente nomes e estado, nunca valores), prévias dos e-mails, eventos do gateway testados, status do cron, endereço do painel e pendências para operar com compradores reais.
```
