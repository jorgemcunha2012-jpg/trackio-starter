export const HOUR=3600000, DAY=24*HOUR;
export function productName(value:unknown):string{
 const raw=String(value||'Sua compra').replace(/[\r\n]+/g,' ').trim().slice(0,200);
 return raw||'Sua compra';
}
export function productSource(value:unknown):string{
 return String(value||'').replace(/[\r\n]+/g,' ').trim().slice(0,120).toUpperCase();
}
export function parsePaidDate(value:unknown):number {
 if(typeof value!=='string'||!value.trim())throw new Error('Data de confirmação ausente');
 const raw=value.trim();
 const normalized=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(raw)?raw.replace(' ','T')+'-03:00':raw;
 if(!/(Z|[+-]\d{2}:\d{2})$/i.test(normalized))throw new Error('Data de confirmação inválida');
 const n=Date.parse(normalized);if(!Number.isFinite(n))throw new Error('Data de confirmação inválida');return n;
}
export function businessDeadline(start:number,days:number,holidays:string[]=[]):number{
 // Calendário da operação: America/Sao_Paulo (UTC−03), preservando hora local.
 const d=new Date(start-3*HOUR);let remaining=days;
 while(remaining>0){d.setUTCDate(d.getUTCDate()+1);const y=d.getUTCFullYear();const iso=d.toISOString().slice(0,10);const national=[`${y}-01-01`,`${y}-04-21`,`${y}-05-01`,`${y}-09-07`,`${y}-10-12`,`${y}-11-02`,`${y}-11-15`,`${y}-11-20`,`${y}-12-25`];if(![0,6].includes(d.getUTCDay())&&!national.includes(iso)&&!holidays.includes(iso))remaining--;}
 return d.getTime()+3*HOUR;
}
export function nextBusinessDispatch(start:number,holidays:string[]=[]):number{
 // O Brasil não adota horário de verão desde 2019; Brasília opera em UTC−03.
 const d=new Date(start-3*HOUR);
 while(true){
  d.setUTCDate(d.getUTCDate()+1);
  const y=d.getUTCFullYear(),iso=d.toISOString().slice(0,10);
  const national=[`${y}-01-01`,`${y}-04-21`,`${y}-05-01`,`${y}-09-07`,`${y}-10-12`,`${y}-11-02`,`${y}-11-15`,`${y}-11-20`,`${y}-12-25`];
  if(![0,6].includes(d.getUTCDay())&&!national.includes(iso)&&!holidays.includes(iso)){d.setUTCHours(8,0,0,0);return d.getTime()+3*HOUR;}
 }
}
export function normalizePayment(payload:any){
 const t=payload?.transaction;if(!t||typeof t.id!=='string'||!t.id||t.id.length>200)throw new Error('Transação inválida');
 const status=String(t.status||'').toUpperCase(),event=String(payload.event||'');
 if(status!=='PAID'||!['payment_approved','paid'].includes(event))return {approved:false,status,event,id:t.id};
 const email=String(t.email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error('E-mail ausente ou inválido');
 const paidAt=parsePaidDate(t.confirmed_date);
 const source=String(t.product_code||t.code||t.product_name||t.product||'').replace(/[\r\n]+/g,' ').trim().slice(0,200);
 return {approved:true,status,event,id:t.id,email,name:String(t.nome||'Cliente').slice(0,150),product:productName(source),productSource:source,productCode:productSource(source),externalId:String(t.external_id_client||t.external_id||'').slice(0,200),phone:normalizePhone(t.phone).slice(0,30),cpf:String(t.cpf||t.document||'').replace(/\D/g,'').slice(0,14),paidAt};
}
export function normalizeClownPayment(payload:any){
 const status=String(payload?.status||'').trim().toUpperCase(),id=String(payload?.transaction_id||payload?.id||'').trim();
 if(!id||id.length>200)throw new Error('Transação inválida');
 const event=String(payload?.webhook_type||'transaction').slice(0,80);
 if(status!=='APPROVED')return {approved:false,status,event,id};
 const customer=payload?.customer||payload?.customer_data?.customer||payload?.customer_data||{};
 const email=String(customer.email||payload?.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error('E-mail ausente ou inválido');
 const product=payload?.product||{};
 const source=String(product.hash||product.code||product.name||payload?.product_code||payload?.product_name||payload?.description||'').replace(/[\r\n]+/g,' ').trim().slice(0,200);
 if(!source)throw new Error('Produto ausente na confirmação');
 const timestamp=String(payload?.timestamp||payload?.updated_at||payload?.paid_at||'').trim();
 const paidAt=timestamp?parsePaidDate(timestamp):Date.now();
 return {approved:true,status,event,id,email,name:String(customer.name||payload?.name||'Cliente').replace(/[\r\n]+/g,' ').trim().slice(0,150),product:productName(source),productSource:source,productCode:productSource(source),externalId:String(payload?.external_id||payload?.store_reference||'').slice(0,200),phone:normalizePhone(customer.phone||payload?.phone).slice(0,30),cpf:String(customer.document||payload?.document||'').replace(/\D/g,'').slice(0,14),paidAt};
}
export function normalizeBravoPayment(payload:any,fallbackProductCode=''){
 const event=String(payload?.type||'').trim().slice(0,80),transaction=payload?.data;
 if(!transaction||typeof transaction!=='object')throw new Error('Transação inválida');
 const id=String(transaction.id||'').trim();
 if(!id||id.length>200)throw new Error('Transação inválida');
 const status=String(transaction.status||'').trim().toUpperCase();
 if(event!=='transaction.paid'||status!=='PAID')return {approved:false,status,event,id};
 const customer=transaction.customer||{};
 const email=String(customer.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error('E-mail ausente ou inválido');
 const metadata=transaction.metadata&&typeof transaction.metadata==='object'?transaction.metadata:{};
 // product_id pertence ao catálogo da BravoPay e não é necessariamente o
 // código do Trackio. Cada integração deve informar product_code no metadata.
 const source=String(metadata.product_code||metadata.trackio_product_code||transaction.product_code||fallbackProductCode).replace(/[\r\n]+/g,' ').trim().slice(0,200);
 if(!source)throw new Error('Produto ausente na confirmação');
 const paidValue=transaction.paid_at||payload.created;
 const paidAt=typeof paidValue==='number'?paidValue*1000:parsePaidDate(String(paidValue||''));
 return {approved:true,status,event,id,email,name:String(customer.name||'Cliente').replace(/[\r\n]+/g,' ').trim().slice(0,150),product:productName(source),productSource:source,productCode:productSource(source),externalId:String(transaction.external_reference||transaction.checkout_id||'').slice(0,200),phone:normalizePhone(customer.phone).slice(0,30),cpf:String(customer.cpf||customer.document||'').replace(/\D/g,'').slice(0,14),paidAt};
}
export function normalizeSagacePayment(payload:any){
 const id=String(payload?.id||'').trim();
 if(!id||id.length>200)throw new Error('Transação inválida');
 const status=String(payload?.status||'').trim().toUpperCase();
 const event='sale.'+status.toLowerCase();
 if(status!=='PAID')return {approved:false,status,event,id};
 const customer=payload?.customer||{};
 const email=String(customer.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error('E-mail ausente ou inválido');
 const source=String(payload?.product_code||'').trim().toUpperCase();
 if(source!=='PN')throw new Error('Produto Sagace não autorizado para esta loja');
 const paidAt=parsePaidDate(payload?.paid_at);
 return {approved:true,status,event,id,email,name:String(customer.name||'Cliente').replace(/[\r\n]+/g,' ').trim().slice(0,150),product:productName(source),productSource:source,productCode:source,externalId:String(payload?.external_id||'').slice(0,200),phone:normalizePhone(customer.phone).slice(0,30),cpf:String(customer.document||'').replace(/\D/g,'').slice(0,14),paidAt};
}
export const escapeHtml=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const dateLabel=(n:number)=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'long',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(n));
export const statusLabel:Record<string,string>={preparing:'Em preparação',in_transit:'Em trânsito',out_for_delivery:'Saiu para entrega',delivered:'Entregue',cancelled:'Cancelado',attention:'Em verificação'};

export function normalizePhone(value:unknown):string{const digits=String(value||'').replace(/\D/g,'');return digits.length===10||digits.length===11?'55'+digits:digits;}
