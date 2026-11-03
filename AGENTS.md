# Orientação para trabalhar neste repositório

Este é um Trackio independente para uma nova operação. Não use o banco, o domínio, as chaves nem os dados de compradores de outra instalação. Para configurar um novo operador, siga `ONBOARDING.md` e o roteiro inicial de `PROMPT-CODEX.md`.

Para começar, leia `README.md`, rode `npm ci`, `npm run setup:local` e as migrações locais. Depois execute `npm test`, `npm run lint` e `npm run build` antes de publicar alterações.

O catálogo da loja deve ser cadastrado pelo administrador master. O nome do produto no e-mail deve vir do catálogo, não do título bruto ou hash do gateway. Eventos de pagamento devem ser validados no servidor; não aceite uma aprovação informada apenas pelo navegador. Mantenha assinatura de webhook, deduplicação e segregação por loja.

Antes de ativar a nova operação, confirme com o operador o prazo real de envio e entrega. O código `BR` deste projeto é interno e não prova uma movimentação de transportadora. Não crie dados de pagamento, entrega ou rastreio que o sistema não tenha confirmado.
