# Onboarding de uma nova operação

Este repositório é uma instalação independente. Ele não compartilha banco, domínio, contas ou chaves com outro Trackio. O [README](README.md) contém os comandos para rodar localmente e publicar em Cloudflare Workers.

## Informações que o operador deve decidir

Preencha estas informações antes de integrar uma loja. Deixe campos desconhecidos pendentes; não invente valores.

| Assunto | Informação necessária |
| --- | --- |
| Acesso | E-mail do administrador master e senha nova para esta instalação. |
| Lojas | Nome e slug de cada loja; um usuário pode administrar várias lojas. |
| Produtos | Para cada loja: código estável enviado pelo checkout/gateway e nome completo que o comprador verá. |
| Gateway | Nome, documentação, ambiente de teste, exemplo real de checkout iniciado e exemplo de pagamento aprovado; informar se o gateway assina webhooks. |
| Rastreamento | Domínio próprio do painel e decisão sobre acesso do comprador por e-mail, telefone, CPF, ordem ou código. |
| E-mail | Domínio verificado no Resend, endereço remetente, endereço que recebe respostas (se houver) e texto aprovado para cada etapa. |
| Logística | Prazo real, dias e horário de expedição, feriados, política de atraso, quando um pedido pode ser marcado como enviado e como a entrega é confirmada. |
| Suporte | Canal oficial e horário de atendimento; WhatsApp só deve aparecer quando houver número da operação. |

Não coloque senhas, tokens, chaves de API ou dados de clientes em issue, prompt, commit ou arquivo versionado. Use `.dev.vars` local e `wrangler secret put` no Worker remoto. `.env.example` lista os nomes das variáveis, sem valores reais.

## O que já existe e o que precisa ser adaptado

O painel master cadastra lojas e produtos. O banco novo começa com uma loja base vazia e sem compradores. A identificação do produto deve usar o código cadastrado da loja. O gateway deve informar a confirmação do pagamento em uma chamada autenticada no servidor.

Os textos dos e-mails estão em `server/email.ts`, e os momentos de agendamento estão em `server/worker.ts`. **Ainda não existe editor de copy ou de prazos por loja no painel.** Se cada loja precisar de textos ou horários próprios, implemente e teste essa configuração antes de operar, sem assumir que preencher o catálogo muda a automação.

| Evento | Comportamento atual |
| --- | --- |
| Checkout/Pix criado | E-mail imediato com produto, PIX e link HTTPS de retomada, se informados. Ainda não há número de ordem de compra. |
| Checkout sem pagamento | Lembrete após 2 horas. A frase de “últimas unidades” está no código; mantenha apenas se for verdadeira para a nova loja. |
| Pagamento aprovado | Cria a ordem, envia confirmação imediata e agenda outra mensagem para 10 minutos depois. |
| Próximo dia útil, 8h de Brasília | Marca automaticamente como enviado, cria um código interno `BR` + 9 dígitos e manda atualização. Isso não confirma coleta por transportadora. |
| Prazo de 5 dias úteis vencido | Marca como “Em verificação”; não confirma entrega automaticamente. |
| Entrega real | Um operador deve confirmar no painel. |

Não ative a automação de envio às 8h se a operação não consegue comprovar que o pedido realmente saiu nessa hora. O código `BR` é apenas um identificador interno, sem consulta à transportadora.

## Sequência de implantação

1. Rode localmente conforme o README. Entre em `/admin`, verifique o catálogo vazio e cadastre uma loja e um produto fictício. Use somente e-mails de teste.
2. Revise a copy e as regras logísticas com o operador. Faça o Codex adaptar templates e agendamento no código quando necessário. Gere uma prévia de cada e-mail antes de enviar testes.
3. Crie um D1 novo na Cloudflare do operador. Configure o ID do banco no `wrangler.jsonc`, aplique migrações e use chaves novas em produção. Configure domínio e cron de cinco minutos.
4. Verifique o domínio remetente no Resend e cadastre `RESEND_API_KEY`, `EMAIL_FROM` e, se houver caixa real, `EMAIL_REPLY_TO`. Um status “enviado” no painel significa que o Resend aceitou a mensagem, não que o Gmail a colocou na caixa de entrada.
5. Integre o backend da loja ao Trackio. Para uma rota com slug, use segredo próprio no mapa `CHECKOUT_WEBHOOK_SECRETS` e assine o JSON bruto com `X-ZuckPay-Signature` no contrato já implementado. Se usar BravoPay ou ClownPay, valide a documentação e os payloads reais antes de configurar as variáveis específicas. Nunca exponha o segredo no frontend.
6. Teste checkout iniciado, pagamento pendente, pagamento aprovado, repetição do webhook, cancelamento do lembrete, emissão do código e leitura da central de e-mails. Confirme a URL do botão de pagamento e a identidade da loja. Só então conecte vendas reais.

O acesso do comprador nesta versão não usa senha nem código de e-mail. Conhecer um identificador de compra pode revelar status e dados de contato. O operador deve aceitar conscientemente essa regra ou pedir ao Codex que implemente uma verificação adicional antes de publicar o painel.

Para iniciar com um agente de código, copie o conteúdo de [PROMPT-CODEX.md](PROMPT-CODEX.md) para uma conversa nova dentro deste repositório.
