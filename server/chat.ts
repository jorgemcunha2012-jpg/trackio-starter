import {dateLabel,statusLabel} from './domain';

export type PurchaseForChat={number:string;product:string;status:string;paid_at:number;due_at:number;dispatch_after:number;tracking_code:string|null;shipped_at:number|null;delivered_at:number|null;events?:{status:string;description:string;at:number}[]};

const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function classifyPurchaseQuestion(question:string){
 const text=normalize(question).slice(0,600);
 if(/cancel|reembolso|estorno|trocar.*enderec|alterar.*enderec/.test(text))return 'changes';
 if(/e-?mail|email/.test(text))return 'email';
 if(/atras|demor|problema|exce|nao chegou|nao recebi/.test(text))return 'delay';
 if(/codigo|rastreio|acompanhar|tracking/.test(text))return 'tracking';
 if(/enviado|envio|despach|saiu.*entrega|transito|a caminho/.test(text))return 'shipping';
 if(/previs|quando.*chega|prazo|entrega/.test(text))return 'delivery';
 if(/pagamento|pix|confirmad|aprovad/.test(text))return 'payment';
 if(/recebi|entregue/.test(text))return 'delivered';
 if(/onde|status|andamento|situacao|pedido|compra/.test(text))return 'status';
 if(/oi|ola|ajuda|duvida|bom dia|boa tarde|boa noite/.test(text))return 'help';
 return 'fallback';
}
const latest=(order:PurchaseForChat)=>order.events?.[0];
const status=(order:PurchaseForChat)=>`Seu pedido ${order.number} está ${statusLabel[order.status]?.toLowerCase()||'em atualização'}.`;
const tracking=(order:PurchaseForChat,origin:string)=>order.tracking_code?`O código de rastreio é ${order.tracking_code}. Você pode acompanhar pelo Trackio em ${origin}.`:`O envio ainda não foi confirmado, por isso este pedido ainda não tem código de rastreio disponível.`;
export function answerPurchaseQuestion(question:string,order:PurchaseForChat,origin:string){
 const intent=classifyPurchaseQuestion(question),event=latest(order);
 const update=event?` Última atualização: ${event.description}, em ${dateLabel(event.at)}.`:'';
 let answer='';
 if(intent==='changes')answer='Por este chat não é possível cancelar pedidos, pedir reembolso ou alterar o endereço. Procure o atendimento oficial da loja para que a equipe valide sua solicitação.';
 else if(intent==='tracking')answer=tracking(order,origin);
 else if(intent==='payment')answer=`O pagamento desta compra foi confirmado em ${dateLabel(order.paid_at)}. A ordem Trackio é ${order.number}.`;
 else if(intent==='email')answer='Os avisos são enviados para o e-mail informado na compra. Consulte também a caixa de spam. Aqui no Trackio você já pode acompanhar o status usando seus dados de compra.';
 else if(intent==='delay')answer=order.status==='attention'?`O prazo previsto desta compra já foi alcançado e a equipe está verificando a entrega.${update}`:`Não há uma ocorrência de atraso registrada para este pedido.${update}`;
 else if(intent==='delivered')answer=order.status==='delivered'?`A entrega foi confirmada em ${dateLabel(order.delivered_at||order.due_at)}.`:`A entrega ainda não foi confirmada no sistema.${update}`;
 else if(intent==='delivery')answer=order.status==='delivered'?`A entrega foi confirmada em ${dateLabel(order.delivered_at||order.due_at)}.`:`A previsão registrada é ${dateLabel(order.due_at)}. Ela considera até cinco dias úteis a partir da confirmação do pagamento.`;
 else if(intent==='shipping')answer=order.status==='preparing'?`Seu pedido está em preparação. Ele será enviado automaticamente às 8h do próximo dia útil, em ${dateLabel(order.dispatch_after)}; o código aparece aqui nesse momento.`:order.status==='out_for_delivery'?`Seu pedido saiu para entrega.${update}`:order.status==='in_transit'?`Seu pedido está em trânsito. ${tracking(order,origin)}`:status(order)+update;
 else if(intent==='status')answer=status(order)+update;
 else if(intent==='help')answer=`Posso consultar o status, o rastreio, o envio, a previsão de entrega ou os avisos por e-mail do pedido ${order.number}.`;
 else answer=`Posso ajudar com o status, rastreio, envio, previsão de entrega e e-mails da sua compra. ${status(order)}`;
 return {intent,answer,suggestions:['Onde está meu pedido?','Qual é o código de rastreio?','Qual a previsão de entrega?','Não recebi o e-mail']};
}
