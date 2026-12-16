import {describe,it,expect,beforeEach,afterEach,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker,{verifyWebhook,runJobs,passwordHash} from '../server/worker';
import {checkoutMessageJoin} from '../server/sql';
import {checkoutEmail,sendEmail} from '../server/email';
import {businessDeadline,nextBusinessDispatch,parsePaidDate,DAY,HOUR} from '../server/domain';
import {answerPurchaseQuestion,classifyPurchaseQuestion} from '../server/chat';
import type {Env} from '../server/types';
const ORIGIN='https://trackio.example';
const now=Date.parse('2026-09-21T14:00:00-03:00');
let db:DatabaseSync,env:Env,tasks:Promise<any>[],sent:any[];
const ctx={waitUntil(p:Promise<any>){tasks.push(p)}};
const sha=async(s:string)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
async function signature(raw:string,t=Math.floor(Date.now()/1000),secret='test-webhook'){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return `t=${t},v1=${Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`${t}.${raw}`))).toString('hex')}`;}
async function clownToken(store='panelas'){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('test-webhook'),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`clownpay:${store}`))).toString('hex');}
async function sagaceToken(){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('test-webhook'),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('sagacepay:panelas'))).toString('hex');}
function dbAdapter(){return {prepare(sql:string){let values:any[]=[];const stmt={bind(...v:any[]){values=v;return stmt},async first(){return db.prepare(sql).get(...values)??null},async all(){return {results:db.prepare(sql).all(...values)}},async run(){return {meta:{changes:Number(db.prepare(sql).run(...values).changes)}}}};return stmt},async batch(stmts:any[]){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}};}
async function request(path:string,body?:any,cookie=''){return worker.fetch(new Request(ORIGIN+path,{method:body?'POST':'GET',headers:{Origin:ORIGIN,...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined}),env,ctx)}
async function drain(){while(tasks.length)await Promise.all(tasks.splice(0));}
async function login(email:string){const t=crypto.randomUUID();db.prepare('INSERT INTO sessions (hash,email,expires_at,is_admin) VALUES (?,?,?,?)').run(await sha(t),email,Date.now()+DAY,email==='admin@example.com'?1:0);return `trackio_session=${t}`}
function payload(id='txn-1',email='buyer@example.com',paid=now){return {event:'payment_approved',transaction:{id,status:'PAID',email,nome:'Maria Souza',product_name:'Kit de produtos',confirmed_date:new Date(paid).toISOString()}}}
async function notify(p:any){const raw=JSON.stringify(p);const response=await worker.fetch(new Request(ORIGIN+'/api/webhooks/zuckpay',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw)},body:raw}),env,ctx);await drain();return response}
async function notifyAt(path:string,p:any){const raw=JSON.stringify(p);const response=await worker.fetch(new Request(ORIGIN+path,{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw)},body:raw}),env,ctx);await drain();return response}
async function checkoutStarted(p:any){const raw=JSON.stringify(p);const response=await worker.fetch(new Request(ORIGIN+'/api/webhooks/checkout-started',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw)},body:raw}),env,ctx);await drain();return response}
async function clownNotify(p:any,token=''){const webhookToken=token||await clownToken();const response=await worker.fetch(new Request(ORIGIN+`/api/webhooks/clownpay/panelas/${webhookToken}`,{method:'POST',body:JSON.stringify(p)}),env,ctx);await drain();return response}
async function sagaceNotify(p:any,token=''){const webhookToken=token||await sagaceToken();const response=await worker.fetch(new Request(ORIGIN+`/api/webhooks/sagacepay/panelas/${webhookToken}`,{method:'POST',body:JSON.stringify(p)}),env,ctx);await drain();return response}
async function checkoutToken(){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.CHECKOUT_STARTED_TOKEN_SECRET!),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('checkout-started:panelas'))).toString('hex')}
async function checkoutStartedWithToken(p:any,token=''){const webhookToken=token||await checkoutToken();const response=await worker.fetch(new Request(ORIGIN+`/api/webhooks/checkout-started/panelas/${webhookToken}`,{method:'POST',body:JSON.stringify(p)}),env,ctx);await drain();return response}
async function bravoNotify(p:any,signatureHeader='BravoPay-Signature',slug='panelas',secret='test-webhook'){const raw=JSON.stringify(p);const response=await worker.fetch(new Request(ORIGIN+`/api/webhooks/bravopay/${slug}`,{method:'POST',headers:{[signatureHeader]:await signature(raw,Math.floor(Date.now()/1000),secret)},body:raw}),env,ctx);await drain();return response}
beforeEach(()=>{vi.spyOn(Date,'now').mockReturnValue(now);db=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));db.exec("INSERT INTO stores (id,slug,name,created_at) VALUES ('bike','bike','Bike',0),('potes','potes','Potes',0),('panelas','panelas','Panelas',0),('airfr','airfr','Airfr',0); INSERT INTO product_catalog (source_code,store_id,product_name,created_at) VALUES ('BK','bike','Bicicleta Bike Ergométrica Spinning Academia Fitness Profissional 120kg',0),('PT','potes','Kit 10 Potes Herméticos de Vidro 640ml Tampa 4 Travas Retangular Premium',0),('PN','panelas','Jogo de Panelas Antiaderente Cerâmico 20 Peças Mônaco Luxo',0),('AF','airfr','Fritadeira Air Fryer Forno Oven 12L Mondial AFON-12L-BI 2000W',0),('PROD_04CDDA5570C86604','airfr','Fritadeira Air Fryer Forno Oven 12L Mondial AFON-12L-BI 2000W',0);");env={DB:dbAdapter() as any,ASSETS:{fetch:async()=>new Response('Not found',{status:404})},WEBHOOK_SECRET:'test-webhook',SESSION_SECRET:'test-session',ADMIN_EMAILS:'admin@example.com',RESEND_API_KEY:'test-key',EMAIL_FROM:'Trackio <test@example.com>',APP_ORIGIN:ORIGIN};tasks=[];sent=[];vi.stubGlobal('fetch',vi.fn(async(_url:any,options:any)=>{sent.push(JSON.parse(options.body));return Response.json({id:'email-'+sent.length})}));});
afterEach(async()=>{await drain();db.close();vi.restoreAllMocks();vi.unstubAllGlobals()});
it('inicia uma nova instalação sem pedidos nem produtos da operação anterior',()=>{const fresh=new DatabaseSync(':memory:');try{for(const file of readdirSync('drizzle').filter(file=>file.endsWith('.sql')).sort())fresh.exec(readFileSync('drizzle/'+file,'utf8'));expect(fresh.prepare('SELECT COUNT(*) AS count FROM orders').get()?.count).toBe(0);expect(fresh.prepare('SELECT COUNT(*) AS count FROM product_catalog').get()?.count).toBe(0);expect(fresh.prepare('SELECT COUNT(*) AS count FROM stores').get()?.count).toBe(1);}finally{fresh.close();}});
it('usa uma identidade neutra nos e-mails da nova operação',()=>{const mail=checkoutEmail({name:'Cliente',product:'Produto',checkout_url:'https://loja.example/checkout'},ORIGIN);expect(mail.html).toContain('Acompanhamento de pedidos');expect(mail.html).not.toContain('/brands/');});
it('aplica o modelo de checkout Mônaco somente à loja configurada',async()=>{
 const data={name:'Maria Souza',product:'Jogo de Panelas Mônaco — Linha Premium (20 peças)',pix_code:'000201TESTE',checkout_url:'https://loja.example/pagamento',store_id:'monaco-premium'};
 for(const reminder of [false,true]){const mail=checkoutEmail(data,ORIGIN,reminder);expect(mail.subject).toBe('Falta pouco para receber seu Jogo de Panelas Mônaco — Linha Premium');expect(mail.html).not.toContain('(20 peças)');expect(mail.html).toContain('000201TESTE');expect(mail.html).toContain('https://loja.example/pagamento');expect(mail.html).toContain(reminder?'Retomar pagamento':'Abrir pagamento Pix');}
 await sendEmail(env,{id:'monaco-test',recipient:'buyer@example.com',subject:'Teste',html:'<p>Teste</p>',store_id:'monaco-premium'});expect(sent[0].from).toBe('Mônaco — Linha Premium <test@example.com>');
});
it('permite ao administrador master testar o remetente configurado sem criar pedido ou PIX',async()=>{expect((await request('/api/admin/email-preview',{recipient:'test@example.com'})).status).toBe(401);const admin=await login('admin@example.com');const response=await request('/api/admin/email-preview',{recipient:'test@example.com'},admin);expect(response.status).toBe(200);expect(sent).toHaveLength(1);expect(sent[0].from).toBe('Trackio <test@example.com>');expect(sent[0].to).toEqual(['test@example.com']);expect(sent[0].subject).toBe('Prévia de e-mail Trackio');expect(sent[0].html).toContain('Nenhuma compra ou cobrança foi criada');expect(db.prepare('SELECT COUNT(*) AS n FROM checkout_sessions').get()?.n).toBe(0);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(0);});
it('usa o remetente configurado em todas as lojas',async()=>{const message={id:'sender-test',recipient:'buyer@example.com',subject:'Pedido',html:'<p>Teste</p>'};await sendEmail(env,{...message,store_id:'panelas'});await sendEmail(env,{...message,id:'other-sender-test',store_id:'potes'});expect(sent[0].from).toBe('Trackio <test@example.com>');expect(sent[1].from).toBe('Trackio <test@example.com>');});
it('envia também texto simples com o PIX e os links de pagamento e suporte',async()=>{const mail=checkoutEmail({name:'Maria',product:'Panelas & Utensílios',pix_code:'000201ABC',checkout_url:'https://loja.example/pagar'},ORIGIN);await sendEmail(env,{id:'plain-text-test',recipient:'buyer@example.com',subject:mail.subject,html:mail.html,store_id:'panelas'});expect(sent[0].text).toContain('Panelas & Utensílios');expect(sent[0].text).toContain('000201ABC');expect(sent[0].text).toContain('https://loja.example/pagar');expect(sent[0].text).toContain(ORIGIN);expect(sent[0].text).not.toMatch(/<[^>]+>/);});

describe('Prazos e assinatura',()=>{
 it('preserva a hora e pula fins de semana e feriados',()=>{expect(new Date(businessDeadline(Date.parse('2026-09-04T14:30:00-03:00'),5)).toISOString()).toBe('2026-09-14T17:30:00.000Z');expect(businessDeadline(now,5)).toBe(Date.parse('2026-09-28T14:00:00-03:00'));expect(businessDeadline(now,5,['2026-09-23'])).toBe(Date.parse('2026-09-29T14:00:00-03:00'))});
 it('agenda o envio para 8h de Brasília no próximo dia útil',()=>{expect(nextBusinessDispatch(Date.parse('2026-09-21T14:00:00-03:00'))).toBe(Date.parse('2026-09-22T08:00:00-03:00'));expect(nextBusinessDispatch(Date.parse('2026-09-18T14:00:00-03:00'))).toBe(Date.parse('2026-09-21T08:00:00-03:00'));expect(nextBusinessDispatch(Date.parse('2026-09-22T14:00:00-03:00'),['2026-09-23'])).toBe(Date.parse('2026-09-24T08:00:00-03:00'))});
 it('interpreta a data da Zuck Pay no fuso da operação',()=>{expect(parsePaidDate('2026-09-21 14:00:00')).toBe(now);expect(()=>parsePaidDate('ontem')).toThrow()});
 it('rejeita assinatura adulterada e antiga',async()=>{const raw='{"hello":true}';expect(await verifyWebhook(raw,await signature(raw),'test-webhook')).toBe(true);expect(await verifyWebhook(raw+' ',await signature(raw),'test-webhook')).toBe(false);expect(await verifyWebhook(raw,await signature(raw,now/1000-301),'test-webhook')).toBe(false)});
});
describe('Fluxo de compra e acesso',()=>{
 it('cria uma ordem sem rastreio e não duplica compra nem e-mail',async()=>{const p:any=payload();p.transaction.product_name='AF';expect((await notify(p)).status).toBe(200);expect((await notify(p)).status).toBe(200);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(1);const order:any=db.prepare('SELECT * FROM orders').get();expect(order.tracking_code).toBeNull();expect(order.product).toContain('Fritadeira Air Fryer');expect(order.due_at).toBe(businessDeadline(now,5));expect(sent.length).toBe(1);expect(sent[0].subject).toBe(order.product);expect(sent[0].html).toContain(order.number)});
 it('classifica novos produtos em uma loja e permite filtro administrativo seguro',async()=>{const admin=await login('admin@example.com');expect((await request('/api/admin/catalog',{storeId:'casa',storeSlug:'casa-e-conforto',storeName:'Casa & Conforto',productCode:'CASA-01',productName:'Aquecedor Inteligente Casa & Conforto'},admin)).status).toBe(200);const p:any=payload('casa-transaction');delete p.transaction.product_name;p.transaction.product_code='casa-01';expect((await notifyAt('/api/webhooks/zuckpay/casa-e-conforto',p)).status).toBe(200);const order:any=db.prepare('SELECT * FROM orders WHERE transaction_id=?').get('casa-transaction');expect(order.store_id).toBe('casa');expect(order.product).toBe('Aquecedor Inteligente Casa & Conforto');const overview:any=await (await worker.fetch(new Request(ORIGIN+'/api/admin/overview?store=casa-e-conforto&q=Aquecedor',{headers:{Cookie:admin}}),env,ctx)).json();expect(overview.orders).toHaveLength(1);expect(overview.orders[0].store_name).toBe('Casa & Conforto');const wrong:any=payload('casa-wrong-route');delete wrong.transaction.product_name;wrong.transaction.product_code='casa-01';expect((await notifyAt('/api/webhooks/zuckpay/principal',wrong)).status).toBe(400);});
 it('associa o catálogo BK à operação Bike',async()=>{const p:any=payload('bike-transaction');delete p.transaction.product_name;p.transaction.product_code='BK';expect((await notifyAt('/api/webhooks/zuckpay/bike',p)).status).toBe(200);const order:any=db.prepare('SELECT * FROM orders WHERE transaction_id=?').get('bike-transaction');expect(order.store_id).toBe('bike');expect(order.product).toBe('Bicicleta Bike Ergométrica Spinning Academia Fitness Profissional 120kg');expect(sent[0].subject).toBe(order.product);});
 it('associa o catálogo PT à operação Potes e mostra o nome completo',async()=>{const p:any=payload('potes-transaction');delete p.transaction.product_name;p.transaction.product_code='PT';expect((await notifyAt('/api/webhooks/zuckpay/potes',p)).status).toBe(200);const order:any=db.prepare('SELECT * FROM orders WHERE transaction_id=?').get('potes-transaction');expect(order.store_id).toBe('potes');expect(order.product).toBe('Kit 10 Potes Herméticos de Vidro 640ml Tampa 4 Travas Retangular Premium');expect(sent[0].subject).toBe(order.product);});
 it('aceita confirmação da ClownPay, encontra o produto pelo código da oferta e mantém a ZuckPay separada',async()=>{const p={transaction_id:'CLOW72OFG05',external_id:'checkout-clown-1',status:'approved',timestamp:'2026-09-21 14:00:00',customer:{name:'Cliente Clown',email:'clown@example.com',phone:'85999991234',document:'52998224725'},product:{name:'UTIL PN10'}};expect((await clownNotify(p)).status).toBe(200);expect((await clownNotify(p)).status).toBe(200);const order:any=db.prepare('SELECT * FROM orders WHERE transaction_id=?').get('CLOW72OFG05');expect(order.store_id).toBe('panelas');expect(order.product).toBe('Jogo de Panelas Antiaderente Cerâmico 20 Peças Mônaco Luxo');expect(order.status).toBe('preparing');expect(sent).toHaveLength(1);expect(db.prepare("SELECT actor FROM events WHERE order_id=? AND status='preparing'").get(order.id)?.actor).toBe('ClownPay');});
 it('rejeita postback da ClownPay sem o token exclusivo da loja',async()=>{const p={transaction_id:'CLOW-invalid',status:'approved',timestamp:'2026-09-21 14:00:00',customer:{name:'Cliente',email:'clown@example.com'},product:{name:'UTIL PN10'}};expect((await clownNotify(p,'0'.repeat(64))).status).toBe(401);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(0);});
 it('recebe confirmação Sagace de Panelas uma única vez, sem alterar outros gateways',async()=>{const p={id:'SAGACE-1',status:'paid',paid_at:new Date(now).toISOString(),external_id:'checkout-sagace-1',product_code:'PN',customer:{name:'Cliente Sagace',email:'sagace@example.com',phone:'21999991234',document:'00332689247'}};expect((await sagaceNotify(p)).status).toBe(200);expect((await sagaceNotify(p)).status).toBe(200);const order:any=db.prepare('SELECT * FROM orders WHERE transaction_id=?').get('SAGACE-1');expect(order.store_id).toBe('panelas');expect(order.product).toBe('Jogo de Panelas Antiaderente Cerâmico 20 Peças Mônaco Luxo');expect(sent).toHaveLength(1);expect(db.prepare("SELECT actor FROM events WHERE order_id=? AND status='preparing'").get(order.id)?.actor).toBe('SagacePay');});
 it('rejeita token Sagace inválido e ignora Pix pendente',async()=>{const p={id:'SAGACE-2',status:'pending',product_code:'PN',customer:{email:'sagace@example.com'}};expect((await sagaceNotify(p,'0'.repeat(64))).status).toBe(401);expect((await sagaceNotify(p)).status).toBe(200);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(0);});
 it('impede Sagace de lançar outro código de produto na loja Panelas',async()=>{const p={id:'SAGACE-3',status:'paid',paid_at:new Date(now).toISOString(),product_code:'AF',customer:{email:'sagace@example.com'}};expect((await sagaceNotify(p)).status).toBe(400);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(0);});
 it('isola o AF na loja Airfr e usa o nome completo nos e-mails',async()=>{
  const product='Fritadeira Air Fryer Forno Oven 12L Mondial AFON-12L-BI 2000W';
  expect(db.prepare("SELECT store_id,product_name FROM product_catalog WHERE source_code='AF'").all()).toEqual([{store_id:'airfr',product_name:product}]);
  env.STORE_WEBHOOK_SECRET_AIRFR='airfr-checkout-secret';
  env.CLOWNPAY_AIRFR_TOKEN='a'.repeat(64);
  const checkout={checkout:{id:'co-airfr-1',email:'airfr@example.com',nome:'Cliente Airfr',product_code:'AF',product_name:product,checkout_url:'https://airfr-six.vercel.app/pagamento',pix_code:'00020101021226810014br.gov.bcb.pix2559pix.example.com/cobv/airfr-1'}};
  const raw=JSON.stringify(checkout);
  const started=await worker.fetch(new Request(ORIGIN+'/api/webhooks/checkout-started/airfr',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw,Math.floor(Date.now()/1000),env.STORE_WEBHOOK_SECRET_AIRFR)},body:raw}),env,ctx);
  await drain();
  expect(started.status).toBe(200);
  expect(db.prepare('SELECT store_id,product FROM checkout_sessions WHERE id=?').get('co-airfr-1')).toMatchObject({store_id:'airfr',product});
  expect(sent[0].subject).toContain(product);
  const paid={transaction_id:'CLOW-AF-1',external_id:'co-airfr-1',status:'approved',timestamp:'2026-09-21 14:00:00',customer:{name:'Cliente Airfr',email:'airfr@example.com'},product:{hash:'prod_04cdda5570c86604',name:'AF'}};
  const wrong=await worker.fetch(new Request(ORIGIN+'/api/webhooks/clownpay/airfr/'+'0'.repeat(64),{method:'POST',body:JSON.stringify(paid)}),env,ctx);
  expect(wrong.status).toBe(401);
  const approved=await worker.fetch(new Request(ORIGIN+'/api/webhooks/clownpay/airfr/'+env.CLOWNPAY_AIRFR_TOKEN,{method:'POST',body:JSON.stringify(paid)}),env,ctx);
  await drain();
  expect(approved.status).toBe(200);
  expect(db.prepare('SELECT store_id,product FROM orders WHERE transaction_id=?').get('CLOW-AF-1')).toMatchObject({store_id:'airfr',product});
 expect(db.prepare("SELECT actor FROM events WHERE order_id=(SELECT id FROM orders WHERE transaction_id=?) AND status='preparing'").get('CLOW-AF-1')).toMatchObject({actor:'ClownPay'});
 });
 it('isola pagamentos BravoPay do AF pelo produto e pela assinatura da loja',async()=>{
  env.BRAVOPAY_AIRFR_SECRET='airfr-bravo-secret';
  env.BRAVOPAY_AIRFR_PRODUCT_ID='cmv2ljylw000706jjvfkf5jc5';
  const p={type:'transaction.paid',created:Math.floor(now/1000),data:{id:'BRAVO-AF-1',status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',product_id:env.BRAVOPAY_AIRFR_PRODUCT_ID,external_reference:'co-airfr-bravo',customer:{name:'Cliente Airfr',email:'airfr-bravo@example.com'},metadata:{product_code:'AF'}}};
  expect((await bravoNotify(p,'BravoPay-Signature','airfr','wrong-secret')).status).toBe(401);
  const unrelated={...p,data:{...p.data,id:'BRAVO-AF-OTHER',product_id:'another-product'}};
  expect((await bravoNotify(unrelated,'BravoPay-Signature','airfr',env.BRAVOPAY_AIRFR_SECRET)).status).toBe(422);
  expect((await bravoNotify(p,'BravoPay-Signature','airfr',env.BRAVOPAY_AIRFR_SECRET)).status).toBe(200);
  expect(db.prepare('SELECT store_id,product FROM orders WHERE transaction_id=?').get('BRAVO-AF-1')).toEqual({store_id:'airfr',product:'Fritadeira Air Fryer Forno Oven 12L Mondial AFON-12L-BI 2000W'});
  expect(db.prepare("SELECT actor FROM events WHERE order_id=(SELECT id FROM orders WHERE transaction_id=?) AND status='preparing'").get('BRAVO-AF-1')).toMatchObject({actor:'BravoPay'});
 });
 it('aceita checkout iniciado pela URL exclusiva da loja sem compartilhar segredo e rejeita token inválido',async()=>{env.CHECKOUT_STARTED_TOKEN_SECRET='checkout-url-secret';const checkout={checkout:{id:'checkout-panelas-url',email:'panelas@example.com',nome:'Cliente Panelas',product_code:'PN',checkout_url:'https://monaco-inoxhome.vercel.app/pagamento',pix_code:'00020101021226810014br.gov.bcb.pix2559pix.example.com/cobv/checkout-panelas-url'}};expect((await checkoutStartedWithToken(checkout)).status).toBe(200);expect(sent).toHaveLength(1);expect(sent[0].from).toBe('Trackio <test@example.com>');expect(sent[0].subject).toBe('Jogo de Panelas Antiaderente Cerâmico 20 Peças Mônaco Luxo');expect(sent[0].html).toContain('PIX copia e cola');expect(sent[0].html).toContain('checkout-panelas-url');expect((await checkoutStartedWithToken({...checkout,checkout:{...checkout.checkout,id:'checkout-panelas-invalid'}},'0'.repeat(64))).status).toBe(401);});
 it('aceita um segredo de checkout exclusivo para a loja',async()=>{const admin=await login('admin@example.com');await request('/api/admin/catalog',{storeId:'escova-modeladora',storeSlug:'escova-modeladora',storeName:'Escova Modeladora',productCode:'EM',productName:'Escova Modeladora GOKOCO'},admin);env.CHECKOUT_WEBHOOK_SECRETS='{"escova-modeladora":"checkout-escova-secret"}';const checkout={checkout:{id:'checkout-escova',email:'escova@example.com',nome:'Cliente Escova',product_code:'EM',checkout_url:'https://loja.exemplo.com/checkout'}};const raw=JSON.stringify(checkout);const response=await worker.fetch(new Request(ORIGIN+'/api/webhooks/checkout-started/escova-modeladora',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw,Math.floor(now/1000),'checkout-escova-secret')},body:raw}),env,ctx);await drain();expect(response.status).toBe(200);expect(sent).toHaveLength(1);expect((await worker.fetch(new Request(ORIGIN+'/api/webhooks/checkout-started/escova-modeladora',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw)},body:raw}),env,ctx)).status).toBe(401);});
 it('aceita uma chave de loja isolada sem alterar o mapa das demais',async()=>{const admin=await login('admin@example.com');await request('/api/admin/catalog',{storeId:'loja-exemplo',storeSlug:'loja-exemplo',storeName:'Loja Exemplo',productCode:'CM-001',productName:'Kit Loja Exemplo'},admin);env.STORE_WEBHOOK_SECRET_LOJA_EXEMPLO='loja-exemplo-unique-secret';const checkout={checkout:{id:'checkout-loja-exemplo',email:'cliente@example.com',nome:'Cliente Marisol',product_code:'CM-001',checkout_url:'https://loja-exemplo.example/checkout/checkout-loja-exemplo'}};const raw=JSON.stringify(checkout);const response=await worker.fetch(new Request(ORIGIN+'/api/webhooks/checkout-started/loja-exemplo',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw,Math.floor(now/1000),'loja-exemplo-unique-secret')},body:raw}),env,ctx);await drain();expect(response.status).toBe(200);expect((await worker.fetch(new Request(ORIGIN+'/api/webhooks/checkout-started/loja-exemplo',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw,Math.floor(now/1000),'wrong-loja-exemplo-secret')},body:raw}),env,ctx)).status).toBe(401);});
 it('aceita pagamento encaminhado com o segredo exclusivo da loja',async()=>{const admin=await login('admin@example.com');await request('/api/admin/catalog',{storeId:'frendz',storeSlug:'frendz-demo',storeName:'Loja Frendz',productCode:'FZ',productName:'Produto Frendz'},admin);env.CHECKOUT_WEBHOOK_SECRETS='{"frendz-demo":"frendz-store-secret"}';const p:any=payload('frendz-payment','frendz@example.com');delete p.transaction.product_name;p.transaction.product_code='FZ';const raw=JSON.stringify(p);const accepted=await worker.fetch(new Request(ORIGIN+'/api/webhooks/zuckpay/frendz-demo',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(raw,Math.floor(now/1000),'frendz-store-secret')},body:raw}),env,ctx);await drain();expect(accepted.status).toBe(200);const invalid:any=payload('frendz-payment-invalid','frendz@example.com');delete invalid.transaction.product_name;invalid.transaction.product_code='FZ';const invalidRaw=JSON.stringify(invalid);const rejected=await worker.fetch(new Request(ORIGIN+'/api/webhooks/zuckpay/frendz-demo',{method:'POST',headers:{'X-ZuckPay-Signature':await signature(invalidRaw)},body:invalidRaw}),env,ctx);expect(rejected.status).toBe(401);});
 it('aceita a confirmação HMAC da BravoPay e associa o produto pelo metadata',async()=>{env.BRAVOPAY_WEBHOOK_SECRET='test-webhook';const p={id:'evt-bravo-1',type:'transaction.paid',created:Math.floor(now/1000),data:{id:'BRAVO-72',status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',external_reference:'checkout-bravo-1',customer:{name:'Cliente Bravo',email:'bravo@example.com',phone:'85999991234'},metadata:{product_code:'PN'}}};expect((await bravoNotify(p)).status).toBe(200);expect((await bravoNotify(p,'X-Bravopay-Signature')).status).toBe(200);const order:any=db.prepare('SELECT * FROM orders WHERE transaction_id=?').get('BRAVO-72');expect(order.store_id).toBe('panelas');expect(order.product).toBe('Jogo de Panelas Antiaderente Cerâmico 20 Peças Mônaco Luxo');expect(sent).toHaveLength(1);expect(db.prepare("SELECT actor FROM events WHERE order_id=? AND status='preparing'").get(order.id)?.actor).toBe('BravoPay');});
 it('rejeita BravoPay sem HMAC e sem código de produto do Trackio',async()=>{env.BRAVOPAY_WEBHOOK_SECRET='test-webhook';const missingProduct={id:'evt-bravo-invalid',type:'transaction.paid',data:{id:'BRAVO-invalid',status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',customer:{email:'bravo@example.com'}}};expect((await bravoNotify(missingProduct,'x-signature')).status).toBe(401);expect((await bravoNotify(missingProduct)).status).toBe(400);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(0);});
 it('aceita segredo próprio da BravoPay por loja',async()=>{const admin=await login('admin@example.com');await request('/api/admin/catalog',{storeId:'escova-modeladora',storeSlug:'escova-modeladora',storeName:'Escova Modeladora',productCode:'EM',productName:'Escova Modeladora GOKOCO'},admin);env.BRAVOPAY_WEBHOOK_SECRETS='{"escova-modeladora":"bravo-escova-secret"}';const p={type:'transaction.paid',data:{id:'BRAVO-EM',status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',customer:{email:'em@example.com'},metadata:{product_code:'EM'}}};expect((await bravoNotify(p,'BravoPay-Signature','escova-modeladora','bravo-escova-secret')).status).toBe(200);expect(db.prepare('SELECT store_id,product FROM orders WHERE transaction_id=?').get('BRAVO-EM')).toEqual({store_id:'escova-modeladora',product:'Escova Modeladora GOKOCO'});expect((await bravoNotify({...p,data:{...p.data,id:'BRAVO-EM-invalid'}})).status).toBe(503);});
 it('recupera produto e loja do checkout recente quando a confirmação não traz produto',async()=>{const checkout={checkout:{id:'checkout-potes-paid',email:'cliente@example.com',nome:'Cliente Teste',product_code:'PT',checkout_url:'https://checkout.exemplo.com/retomar/checkout-potes-paid'}};await checkoutStarted(checkout);const p:any=payload('potes-paid-without-product','cliente@example.com');delete p.transaction.product_name;expect((await notify(p)).status).toBe(200);const order:any=db.prepare('SELECT * FROM orders WHERE transaction_id=?').get('potes-paid-without-product');expect(order.product).toBe('Kit 10 Potes Herméticos de Vidro 640ml Tampa 4 Travas Retangular Premium');expect(order.store_id).toBe('potes');expect(db.prepare('SELECT completed_at FROM checkout_sessions WHERE id=?').get('checkout-potes-paid')?.completed_at).toBe(now);});
 it('recusa uma confirmação sem produto quando não há checkout para associar',async()=>{const p:any=payload('missing-product','no-checkout@example.com');delete p.transaction.product_name;expect((await notify(p)).status).toBe(422);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(0);});
 it('envia o primeiro e-mail de PIX e agenda o segundo lembrete para duas horas, sem repetir a sessão',async()=>{const checkout={checkout:{id:'checkout-af-1',email:'cliente@example.com',nome:'Cliente Teste',product_code:'AF',checkout_url:'https://checkout.exemplo.com/retomar/checkout-af-1',pix_code:'00020126580014BR.GOV.BCB.PIX0123pix-teste',pix_qr_code_url:'https://gateway.exemplo.com/pix/qr.png'}};expect((await checkoutStarted(checkout)).status).toBe(200);expect(sent).toHaveLength(1);const recovery:any=db.prepare("SELECT * FROM messages WHERE kind='checkout_recovery'").get();expect(recovery.due_at).toBe(now+2*HOUR);expect(db.prepare("SELECT status FROM messages WHERE kind='checkout_started'").get()?.status).toBe('sent');expect(db.prepare('SELECT pix_code,pix_qr_code_url FROM checkout_sessions WHERE id=?').get('checkout-af-1')).toEqual({pix_code:'00020126580014BR.GOV.BCB.PIX0123pix-teste',pix_qr_code_url:'https://gateway.exemplo.com/pix/qr.png'});expect(db.prepare('SELECT COUNT(*) AS n FROM checkout_sessions').get()?.n).toBe(1);expect((await checkoutStarted(checkout)).status).toBe(200);expect(sent).toHaveLength(1);expect(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind='checkout_recovery'").get()?.n).toBe(1);db.prepare("UPDATE messages SET html='modelo antigo' WHERE kind='checkout_recovery'").run();vi.spyOn(Date,'now').mockReturnValue(now+2*HOUR-1);await runJobs(env);expect(sent).toHaveLength(1);vi.spyOn(Date,'now').mockReturnValue(now+2*HOUR);await runJobs(env);expect(sent).toHaveLength(2);expect(sent[0].subject).toContain('Fritadeira Air Fryer');expect(sent[0].html).toContain('Cliente');expect(sent[0].html).toContain('Já separamos o seu');expect(sent[0].html).toContain('ainda não identificamos o pagamento deste pedido');expect(sent[0].html).not.toContain('Pagamento por PIX');expect(sent[0].html).toContain('00020126580014BR.GOV.BCB.PIX0123pix-teste');expect(sent[0].html).toContain('https://gateway.exemplo.com/pix/qr.png');expect(sent[0].html).toContain('Abrir pagamento por PIX');expect(sent[0].html).toContain('https://checkout.exemplo.com/retomar/checkout-af-1');expect(sent[1].html).toContain('Seu pedido continua disponível');expect(sent[1].html).toContain('Últimas unidades disponíveis em preço promocional');expect(sent[1].html).toContain('8 horas da manhã do próximo dia útil');expect(sent[1].html).toContain('Gerar novo QR Code');expect(sent[1].html).toContain('https://checkout.exemplo.com/retomar/checkout-af-1');expect(sent[1].html).not.toContain('modelo antigo');expect(sent[1].html).toContain('Acompanhamento de pedidos');});
 it('cancela o segundo lembrete quando o pagamento é confirmado antes de duas horas',async()=>{const checkout={checkout:{id:'checkout-af-paid',email:'cliente@example.com',nome:'Cliente Teste',product_code:'AF',checkout_url:'https://checkout.exemplo.com/retomar/checkout-af-paid'}};await checkoutStarted(checkout);const p:any=payload('paid-after-checkout','cliente@example.com');p.transaction.product_name='AF';p.transaction.external_id_client='checkout-af-paid';await notify(p);expect(sent).toHaveLength(2);expect(db.prepare("SELECT status,last_error FROM messages WHERE id='checkout:checkout-af-paid:recovery'").get()).toEqual({status:'cancelled',last_error:'Pagamento confirmado antes da recuperação.'});expect(db.prepare('SELECT completed_at FROM checkout_sessions WHERE id=?').get('checkout-af-paid')?.completed_at).toBe(now);vi.spyOn(Date,'now').mockReturnValue(now+2*HOUR);await runJobs(env);expect(sent.filter(m=>m.html.includes('Seu pedido continua disponível'))).toHaveLength(0);});
 it('não cria ordem para pagamento pendente',async()=>{const p=payload();p.event='payment_pending';p.transaction.status='PENDING';expect((await notify(p)).status).toBe(200);expect(db.prepare('SELECT COUNT(*) AS n FROM orders').get()?.n).toBe(0)});
 it('isola compras entre compradores e bloqueia a administração',async()=>{await notify(payload());const other=await login('other@example.com');const r=await request('/api/orders',undefined,other);expect((await r.json() as any).orders).toEqual([]);expect((await request('/api/admin/overview',undefined,other)).status).toBe(403);expect((await request('/api/orders')).status).toBe(401)});
 it('desativa os endpoints de OTP sem enviar e-mail',async()=>{expect((await request('/api/auth/request',{email:'buyer@example.com'})).status).toBe(410);expect((await request('/api/auth/verify',{code:'123456'})).status).toBe(410);expect(sent).toEqual([])});
 it('confirma o pagamento após dez minutos e, às 8h úteis, envia, libera um BR de nove dígitos e registra uma única atualização',async()=>{await notify(payload());const o:any=db.prepare('SELECT * FROM orders').get();expect(o.dispatch_after).toBe(nextBusinessDispatch(now));expect(sent).toHaveLength(1);expect(sent[0].subject).toBe(o.product);expect(sent[0].html).toContain(ORIGIN);vi.spyOn(Date,'now').mockReturnValue(now+10*60000-1);await runJobs(env);expect(sent).toHaveLength(1);vi.spyOn(Date,'now').mockReturnValue(now+10*60000);await runJobs(env);expect(sent).toHaveLength(2);expect(sent[1].subject).toBe(o.product);expect(sent[1].html).toContain('chat de suporte');vi.spyOn(Date,'now').mockReturnValue(o.dispatch_after-1);await runJobs(env);expect(db.prepare('SELECT status FROM orders').get()?.status).toBe('preparing');vi.spyOn(Date,'now').mockReturnValue(o.dispatch_after);await runJobs(env);const shipped:any=db.prepare('SELECT * FROM orders').get();expect(shipped.status).toBe('out_for_delivery');expect(shipped.shipped_at).toBe(o.dispatch_after);expect(shipped.tracking_code).toMatch(/^BR\d{9}$/);expect(sent).toHaveLength(3);expect(sent[2].subject).toBe(o.product);expect(sent[2].html).toContain('saiu para entrega');expect(sent[2].html).toContain(shipped.tracking_code);expect(sent[2].html).toContain(ORIGIN);await runJobs(env);expect(db.prepare("SELECT COUNT(*) AS n FROM events WHERE status='out_for_delivery'").get()?.n).toBe(1);expect(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind='out_for_delivery'").get()?.n).toBe(1)});
 it('prazo vencido nunca confirma a entrega automaticamente',async()=>{await notify(payload());vi.spyOn(Date,'now').mockReturnValue(now+8*DAY);await runJobs(env);const o:any=db.prepare('SELECT * FROM orders').get();expect(o.status).toBe('attention');expect(o.delivered_at).toBeNull();const admin=await login('admin@example.com');expect((await request('/api/admin/transition',{orderId:o.id,status:'delivered'},admin)).status).toBe(200)});
 it('cancela próximas mensagens em caso de estorno',async()=>{await notify(payload());const p=payload();p.transaction.status='REFUNDED';p.event='payment_refunded';expect((await notify(p)).status).toBe(200);expect(db.prepare('SELECT status FROM orders').get()?.status).toBe('cancelled');expect(db.prepare("SELECT status FROM messages WHERE kind='payment_confirmed'").get()?.status).toBe('cancelled')});
 it('rejeita alteração de outro site',async()=>{const admin=await login('admin@example.com');const r=await worker.fetch(new Request(ORIGIN+'/api/admin/settings',{method:'POST',headers:{Origin:'https://wrong.example',Cookie:admin},body:'{}'}),env,ctx);expect(r.status).toBe(403)});
});

it('senha administrativa continua obrigatória',async()=>{
 env.ADMIN_PASSWORD_SALT='test-salt';env.ADMIN_PASSWORD_HASH=await passwordHash('test-password-long',env.ADMIN_PASSWORD_SALT);
 expect((await request('/api/auth/admin',{email:'admin@example.com',password:'wrong'})).status).toBe(401);
 const r=await request('/api/auth/admin',{email:'admin@example.com',password:'test-password-long'});expect(r.status).toBe(200);expect(r.headers.get('set-cookie')).toContain('Max-Age=604800');
 expect((await request('/api/admin/overview',undefined,r.headers.get('set-cookie')!)).status).toBe(200);
 expect((await request('/api/admin/overview')).status).toBe(401);
});

it('cria uma conta de loja isolada sem dar acesso às demais lojas',async()=>{
 env.ADMIN_PASSWORD_SALT='master-salt';env.ADMIN_PASSWORD_HASH=await passwordHash('master-password',env.ADMIN_PASSWORD_SALT);
 const masterLogin=await request('/api/auth/admin',{email:'admin@example.com',password:'master-password'});const masterCookie=masterLogin.headers.get('set-cookie')!;
 const created=await request('/api/admin/users',{email:'owner@example.com',password:'owner-test-password',storeId:'loja-exemplo',storeSlug:'loja-exemplo',storeName:'Loja Exemplo'},masterCookie);expect(created.status).toBe(200);
 const accounts:any=await (await request('/api/admin/users',undefined,masterCookie)).json();expect(accounts.users).toEqual(expect.arrayContaining([expect.objectContaining({email:'owner@example.com',store_id:'loja-exemplo',store_slug:'loja-exemplo',store_name:'Loja Exemplo',role:'owner'})]));
 const boazLogin=await request('/api/auth/admin',{email:'owner@example.com',password:'owner-test-password'});expect(boazLogin.status).toBe(200);const boazCookie=boazLogin.headers.get('set-cookie')!;
 const me:any=await (await worker.fetch(new Request(ORIGIN+'/api/me',{headers:{Cookie:boazCookie}}),env,ctx)).json();expect(me).toMatchObject({email:'owner@example.com',admin:true,master:false});
 await notify(payload('master-order'));
 const overview:any=await (await worker.fetch(new Request(ORIGIN+'/api/admin/overview',{headers:{Cookie:boazCookie}}),env,ctx)).json();expect(overview.stores).toEqual([{id:'loja-exemplo',slug:'loja-exemplo',name:'Loja Exemplo'}]);expect(overview.orders).toEqual([]);
 expect((await request('/api/admin/users',undefined,boazCookie)).status).toBe(403);
 expect((await worker.fetch(new Request(ORIGIN+'/api/admin/settings',{headers:{Cookie:boazCookie}}),env,ctx)).status).toBe(403);
});

it('restringe a central de e-mails à loja vinculada da conta',async()=>{
 env.ADMIN_PASSWORD_SALT='master-salt';env.ADMIN_PASSWORD_HASH=await passwordHash('master-password',env.ADMIN_PASSWORD_SALT);
 const master=(await request('/api/auth/admin',{email:'admin@example.com',password:'master-password'})).headers.get('set-cookie')!;
 await request('/api/admin/users',{email:'owner@casa.test',password:'owner-password',storeId:'loja-exemplo',storeSlug:'loja-exemplo',storeName:'Loja Exemplo'},master);
 await request('/api/admin/catalog',{storeId:'loja-exemplo',storeSlug:'loja-exemplo',storeName:'Loja Exemplo',productCode:'CM-001',productName:'Produto Loja Exemplo'},master);
 const casa:any=payload('casa-email-order','casa@buyer.test');delete casa.transaction.product_name;casa.transaction.product_code='CM-001';await notifyAt('/api/webhooks/zuckpay/loja-exemplo',casa);await notify(payload('principal-email-order','other@buyer.test'));
 const owner=(await request('/api/auth/admin',{email:'owner@casa.test',password:'owner-password'})).headers.get('set-cookie')!;
 const listed:any=await (await request('/api/admin/messages',undefined,owner)).json();expect(listed.buyers).toHaveLength(1);expect(listed.buyers[0].email).toBe('casa@buyer.test');
 const masterListed:any=await (await request('/api/admin/messages?store=loja-exemplo',undefined,master)).json();expect(masterListed.buyers).toHaveLength(1);expect(masterListed.buyers[0].email).toBe('casa@buyer.test');
 const casaMessage:any=db.prepare("SELECT id FROM messages WHERE recipient='casa@buyer.test' LIMIT 1").get();const otherMessage:any=db.prepare("SELECT id FROM messages WHERE recipient='other@buyer.test' LIMIT 1").get();
 expect((await request(`/api/admin/messages/${encodeURIComponent(casaMessage.id)}`,undefined,owner)).status).toBe(200);expect((await request(`/api/admin/messages/${encodeURIComponent(otherMessage.id)}`,undefined,owner)).status).toBe(404);
});

it('gera somente pedidos fictícios para demonstração administrativa',async()=>{
 const admin=await login('admin@example.com');const first:any=await (await request('/api/admin/demo-orders',{},admin)).json();expect(first.email).toBe('teste.trackio@exemplo.com');expect(first.orders).toHaveLength(3);expect(sent).toEqual([]);const lookup:any=await (await request('/api/lookup',{lookupType:'email',identifier:first.email})).json();expect(lookup.orders).toHaveLength(3);const second:any=await (await request('/api/admin/demo-orders',{},admin)).json();expect(second.orders).toHaveLength(3);expect(db.prepare("SELECT COUNT(*) AS n FROM orders WHERE transaction_id LIKE 'demo-chat-%'").get()?.n).toBe(3);
});

it('envia manualmente o segundo lembrete apenas para checkouts de hoje sem pagamento',async()=>{
 const open={checkout:{id:'checkout-open',email:'open@example.com',nome:'Cliente Aberto',product_code:'AF',checkout_url:'https://checkout.exemplo.com/open'}};
 const paid={checkout:{id:'checkout-paid',email:'paid@example.com',nome:'Cliente Pago',product_code:'AF',checkout_url:'https://checkout.exemplo.com/paid'}};
 await checkoutStarted(open);await checkoutStarted(paid);
 // Simula as sessões criadas pela versão anterior, que guardava o e-mail inicial
 // no próprio registro de recuperação e por isso ainda precisam do segundo aviso.
 db.prepare("UPDATE messages SET due_at=?,status='sent' WHERE id='checkout:checkout-open:recovery'").run(now);
 const payment:any=payload('paid-batch','paid@example.com');payment.transaction.product_name='AF';payment.transaction.external_id_client='checkout-paid';await notify(payment);
 const admin=await login('admin@example.com');const r:any=await (await request('/api/admin/checkout-recovery',{},admin)).json();expect(r).toMatchObject({ok:true,queued:1,accepted:1});expect(sent.filter(m=>m.html.includes('Seu pedido continua disponível'))).toHaveLength(1);
 const duplicate:any=await (await request('/api/admin/checkout-recovery',{},admin)).json();expect(duplicate).toMatchObject({ok:true,queued:0,accepted:1});expect(sent.filter(m=>m.html.includes('Seu pedido continua disponível'))).toHaveLength(1);
});

it('permite ao administrador buscar e ler o conteúdo de um e-mail por comprador',async()=>{
 const p:any=payload('message-reader','maria.souza@example.com');p.transaction.nome='Maria Souza';await notify(p);const admin=await login('admin@example.com');const history:any=await (await request('/api/admin/messages?q=Maria',undefined,admin)).json();expect(history.messages).toHaveLength(2);expect(history.messages.every((m:any)=>m.buyer_name==='Maria Souza')).toBe(true);expect(history.messages[0].buyer_name).toBe('Maria Souza');expect(history.messages[0].buyer_email).toBe('maria.souza@example.com');expect(history.buyers).toHaveLength(1);expect(history.buyers[0]).toMatchObject({name:'Maria Souza',email:'maria.souza@example.com'});expect(history.buyers[0].tags).toContain('purchased');expect(history.buyers[0].messages).toHaveLength(2);const detail:any=await (await request(`/api/admin/messages/${encodeURIComponent(history.messages[0].id)}`,undefined,admin)).json();expect(detail.message.subject).toContain('Kit de produtos');expect(detail.message.html).toContain('Maria');expect(detail.message.html).toContain('Trackio');
});

it('consulta checkouts pelo índice e preserva a busca por nome no painel de e-mails',async()=>{
 const first={checkout:{id:'co-1',email:'alice@example.com',nome:'Alice Silva',product_code:'AF',checkout_url:'https://checkout.exemplo.com/co-1'}};
 const second={checkout:{id:'co-10',email:'beatriz@example.com',nome:'Beatriz Souza',product_code:'AF',checkout_url:'https://checkout.exemplo.com/co-10'}};
 await checkoutStarted(first);await checkoutStarted(second);
 const admin=await login('admin@example.com');
 const history:any=await (await request('/api/admin/messages?q=Alice',undefined,admin)).json();
 expect(history.buyers).toHaveLength(1);expect(history.buyers[0].name).toBe('Alice Silva');expect(history.buyers[0].messages).toHaveLength(2);
 const plan=db.prepare(`EXPLAIN QUERY PLAN SELECT m.id,c.id FROM messages m LEFT JOIN checkout_sessions c ON ${checkoutMessageJoin}`).all() as any[];
 expect(plan.some(step=>String(step.detail).includes('SEARCH c USING COVERING INDEX')&&String(step.detail).includes('id=?'))).toBe(true);
 const phonePlan=db.prepare("EXPLAIN QUERY PLAN SELECT o.id FROM orders o WHERE REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(o.phone,'+',''),' ',''),'(',''),')',''),'-',''),'.','') IN (?,?) ORDER BY o.paid_at DESC LIMIT 100").all('5585999999999','85999999999') as any[];
 expect(phonePlan.some(step=>String(step.detail).includes('idx_orders_phone_digits'))).toBe(true);
 const overviewPlan=db.prepare('EXPLAIN QUERY PLAN SELECT o.id FROM orders o ORDER BY o.paid_at DESC LIMIT 50').all() as any[];
 expect(overviewPlan.some(step=>String(step.detail).includes('idx_orders_paid_at'))).toBe(true);
});

it('identifica checkout pendente e falha de e-mail nas tags do comprador',async()=>{const checkout={checkout:{id:'checkout-tags',email:'tags@example.com',nome:'Cliente Tags',product_code:'AF',checkout_url:'https://checkout.exemplo.com/tags'}};await checkoutStarted(checkout);db.prepare("UPDATE messages SET status='failed' WHERE id='checkout:checkout-tags:recovery'").run();const admin=await login('admin@example.com');const history:any=await (await request('/api/admin/messages?q=tags@example.com',undefined,admin)).json();expect(history.buyers).toHaveLength(1);expect(history.buyers[0].tags).toEqual(expect.arrayContaining(['payment_pending','email_failed']));});
it('suspende lembrete e sinaliza conferência durante falha conhecida da BravoPay',async()=>{env.BRAVOPAY_PANELAS_REVIEW_FROM=new Date(now-HOUR).toISOString();env.BRAVOPAY_PANELAS_REVIEW_TO=new Date(now+HOUR).toISOString();const checkout={checkout:{id:'checkout-review-panelas',email:'review@example.com',nome:'Cliente Revisão',product_code:'PN',checkout_url:'https://checkout.exemplo.com/panelas'}};await checkoutStarted(checkout);expect(db.prepare('SELECT store_id FROM checkout_sessions WHERE id=?').get('checkout-review-panelas')?.store_id).toBe('panelas');const admin=await login('admin@example.com');const history:any=await (await request('/api/admin/messages?q=review@example.com',undefined,admin)).json();expect(history.buyers[0].tags).toContain('payment_review');expect(history.buyers[0].tags).not.toContain('payment_pending');await runJobs(env);expect(db.prepare("SELECT status FROM messages WHERE id='checkout:checkout-review-panelas:recovery'").get()?.status).toBe('cancelled');vi.spyOn(Date,'now').mockReturnValue(now+2*HOUR);await runJobs(env);expect(sent).toHaveLength(1);});

it('continua bloqueando lembrete antigo depois que a varredura em massa expira',async()=>{
 env.BRAVOPAY_PANELAS_REVIEW_FROM=new Date(now-HOUR).toISOString();env.BRAVOPAY_PANELAS_REVIEW_TO=new Date(now+HOUR).toISOString();
 await checkoutStarted({checkout:{id:'checkout-review-late',email:'late@example.com',nome:'Cliente Revisão',product_code:'PN',checkout_url:'https://checkout.exemplo.com/panelas'}});
 vi.spyOn(Date,'now').mockReturnValue(now+2*DAY);await runJobs(env);
 expect(db.prepare("SELECT status FROM messages WHERE id='checkout:checkout-review-late:recovery'").get()?.status).toBe('cancelled');
 expect(sent).toHaveLength(1);
});

it('não mostra checkout pago como pendente e cancela também lembretes manuais',async()=>{
 const checkout={checkout:{id:'checkout-paid-panel',email:'paid-panel@example.com',nome:'Cliente Pago',product_code:'AF',checkout_url:'https://checkout.exemplo.com/pago'}};
 await checkoutStarted(checkout);
 db.prepare("INSERT INTO messages (id,kind,recipient,subject,html,status,due_at,attempts,created_at) VALUES (?,?,?,'Lembrete','<p>PIX</p>','pending',?,0,?)").run('checkout:checkout-paid-panel:recovery:manual','checkout_recovery','paid-panel@example.com',now+2*HOUR,now);
 const p:any=payload('paid-panel','paid-panel@example.com',now-2*60000);p.transaction.product_name='AF';p.transaction.external_id_client='checkout-paid-panel';
 expect((await notify(p)).status).toBe(200);
 expect(db.prepare("SELECT status FROM messages WHERE id='checkout:checkout-paid-panel:recovery:manual'").get()?.status).toBe('cancelled');
 const admin=await login('admin@example.com');const history:any=await (await request('/api/admin/messages?q=paid-panel@example.com',undefined,admin)).json();
 expect(history.buyers[0].tags).toContain('purchased');expect(history.buyers[0].tags).not.toContain('payment_pending');
});

it('confere a compra novamente antes de enviar lembretes de uma sessão histórica',async()=>{
 const checkout={checkout:{id:'checkout-stale-paid',email:'stale@example.com',nome:'Cliente',product_code:'AF',checkout_url:'https://checkout.exemplo.com/stale'}};
 await checkoutStarted(checkout);
 const p:any=payload('paid-stale','stale@example.com');p.transaction.product_name='AF';await notify(p);
 db.prepare("UPDATE checkout_sessions SET completed_at=NULL WHERE id='checkout-stale-paid'").run();
 db.prepare("UPDATE messages SET status='pending',due_at=? WHERE id='checkout:checkout-stale-paid:recovery'").run(now);
 const before=sent.length;await runJobs(env);
 expect(sent).toHaveLength(before);expect(db.prepare("SELECT status FROM messages WHERE id='checkout:checkout-stale-paid:recovery'").get()?.status).toBe('cancelled');
 const admin=await login('admin@example.com');const history:any=await (await request('/api/admin/messages?q=stale@example.com',undefined,admin)).json();expect(history.buyers[0].tags).toEqual(['purchased']);
});

it('não envia aviso de PIX quando o checkout chega depois da compra identificada',async()=>{
 const p:any=payload('late-payment','late@example.com');p.transaction.product_name='AF';p.transaction.external_id_client='checkout-late';await notify(p);
 const before=sent.length;vi.spyOn(Date,'now').mockReturnValue(now+60000);
 const checkout={checkout:{id:'checkout-late',email:'late@example.com',nome:'Cliente',product_code:'AF',checkout_url:'https://checkout.exemplo.com/late'}};
 expect((await checkoutStarted(checkout)).status).toBe(200);expect(sent).toHaveLength(before);
 expect(db.prepare("SELECT completed_at FROM checkout_sessions WHERE id='checkout-late'").get()?.completed_at).toBe(now+60000);
});

it('usa o segredo dedicado de Panelas quando há uma entrada antiga no mapa BravoPay',async()=>{
 env.BRAVOPAY_WEBHOOK_SECRET='correct-panelas-secret';env.BRAVOPAY_WEBHOOK_SECRETS='{"panelas":"old-panelas-secret"}';
 const p={type:'transaction.paid',data:{id:'BRAVO-panelas-key',status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',customer:{email:'bravo-key@example.com'},metadata:{product_code:'PN'}}};
 expect((await bravoNotify(p,'BravoPay-Signature','panelas','correct-panelas-secret')).status).toBe(200);
 expect(db.prepare("SELECT COUNT(*) AS n FROM orders WHERE transaction_id='BRAVO-panelas-key'").get()?.n).toBe(1);
});

it('aceita plr lec2 e plr lec3 sem aceitar uma terceira assinatura',async()=>{
 env.BRAVOPAY_WEBHOOK_SECRET='panelas-lec2-secret';
 env.BRAVOPAY_PANELAS_LEC3_SECRET='panelas-lec3-secret';
 const event=(id:string)=>({type:'transaction.paid',data:{id,status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',customer:{email:'duas-contas@example.com'},metadata:{product_code:'PN'}}});
 expect((await bravoNotify(event('BRAVO-lec2'),'BravoPay-Signature','panelas','panelas-lec2-secret')).status).toBe(200);
 expect((await bravoNotify(event('BRAVO-lec3'),'BravoPay-Signature','panelas','panelas-lec3-secret')).status).toBe(200);
 expect((await bravoNotify(event('BRAVO-invalid'),'BravoPay-Signature','panelas','another-account-secret')).status).toBe(401);
});

it('associa o produto BravoPay aprovado pelo ID e rejeita produtos alheios',async()=>{
 env.BRAVOPAY_WEBHOOK_SECRET='panelas-secret';
 env.BRAVOPAY_PRODUCT_CODES_JSON='{"panelas":{"product-panelas-id":"PN"}}';
 const event={type:'transaction.paid',data:{id:'BRAVO-mapped',product_id:'product-panelas-id',status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',customer:{email:'mapped@example.com'}}};
 expect((await bravoNotify(event,'BravoPay-Signature','panelas','panelas-secret')).status).toBe(200);
 expect(db.prepare("SELECT product FROM orders WHERE transaction_id='BRAVO-mapped'").get()?.product).toBe('Jogo de Panelas Antiaderente Cerâmico 20 Peças Mônaco Luxo');
 const unrelated={...event,data:{...event.data,id:'BRAVO-unrelated',product_id:'another-product'}};
 expect((await bravoNotify(unrelated,'BravoPay-Signature','panelas','panelas-secret')).status).toBe(422);
 expect(db.prepare("SELECT COUNT(*) AS n FROM orders WHERE transaction_id='BRAVO-unrelated'").get()?.n).toBe(0);
});

it('reconhece um produto da plr lec3 pelo ID com a nova assinatura',async()=>{
 env.BRAVOPAY_WEBHOOK_SECRET='panelas-lec2-secret';
 env.BRAVOPAY_PANELAS_LEC3_SECRET='panelas-lec3-secret';
 env.BRAVOPAY_PRODUCT_CODES_JSON='{"panelas":{"product-lec2":"PN","product-lec3":"PN"}}';
 const event={type:'transaction.paid',data:{id:'BRAVO-lec3-product',product_id:'product-lec3',status:'PAID',paid_at:'2026-09-21T14:00:00-03:00',customer:{email:'lec3@example.com'},metadata:{product_code:'PN'}}};
 expect((await bravoNotify(event,'BravoPay-Signature','panelas','panelas-lec3-secret')).status).toBe(200);
 expect(db.prepare("SELECT product FROM orders WHERE transaction_id='BRAVO-lec3-product'").get()?.product).toBe('Jogo de Panelas Antiaderente Cerâmico 20 Peças Mônaco Luxo');
});

describe('Consulta direta com dados mínimos',()=>{
 for(const lookupType of ['email','order','tracking','phone','cpf'])it(`consulta por ${lookupType} sem OTP, sessão ou dados pessoais`,async()=>{
 const p:any=payload();p.transaction.phone='+55 (85) 99999-1234';p.transaction.cpf='529.982.247-25';await notify(p);
 const o:any=db.prepare('SELECT * FROM orders').get();db.prepare('UPDATE orders SET tracking_code=? WHERE id=?').run('TRK-ABC123',o.id);
 const values:Record<string,string>={email:'BUYER@example.com',order:o.number.toLowerCase(),tracking:'trk-abc123',phone:'(85) 99999-1234',cpf:'529.982.247-25'};
 sent=[];const r=await request('/api/lookup',{lookupType,identifier:values[lookupType]});expect(r.status).toBe(200);const data:any=await r.json();expect(data.orders[0].number).toBe(o.number);expect(data.orders[0].status).toBe('preparing');
 for(const field of ['name','cpf','cpf_hash','transaction_id','external_id'])expect(data.orders[0]).not.toHaveProperty(field);
 expect(data.orders[0].product).toBe('Kit de produtos');expect(data.orders[0].buyer_name).toBe('Maria Souza');expect(data.orders[0].email).toBe('buyer@example.com');expect(data.orders[0].phone).toBe('5585999991234');expect(r.headers.get('set-cookie')).toBeNull();expect(sent).toEqual([]);
 expect((await request('/api/admin/overview')).status).toBe(401);
 });
 it('consulta por ordem não revela outras compras do mesmo e-mail',async()=>{
 await notify(payload('one'));await notify(payload('two'));const o:any=db.prepare('SELECT * FROM orders LIMIT 1').get();const data:any=await (await request('/api/lookup',{lookupType:'order',identifier:o.number})).json();expect(data.orders).toHaveLength(1);
 });
 it('não retorna pedidos para dados inexistentes ou inválidos',async()=>{
 await notify(payload());expect((await (await request('/api/lookup',{lookupType:'order',identifier:'TIO-NOTFOUND'})).json() as any).orders).toEqual([]);
 expect((await request('/api/lookup',{lookupType:'cpf',identifier:'123'})).status).toBe(400);
 expect((await request('/api/lookup',{lookupType:'phone',identifier:'abc'})).status).toBe(400);
 });
 it('normaliza telefone e encontra registros anteriores formatados',async()=>{
 await notify(payload());db.prepare('UPDATE orders SET phone=?').run('(85) 99999-1234');sent=[];const r=await request('/api/lookup',{lookupType:'phone',identifier:'+55 (85) 99999-1234'});expect((await r.json() as any).orders).toHaveLength(1);expect(sent).toEqual([]);
 });
 it('limita tentativas de consulta',async()=>{for(let i=0;i<10;i++)expect((await request('/api/lookup',{lookupType:'order',identifier:'none'})).status).toBe(200);expect((await request('/api/lookup',{lookupType:'order',identifier:'none'})).status).toBe(429)});
 it('responde dúvidas pelo mesmo contexto da consulta, sem aceitar outra ordem',async()=>{await notify(payload());const order:any=db.prepare('SELECT * FROM orders').get();const ok=await request('/api/chat',{lookupType:'email',identifier:'buyer@example.com',orderNumber:order.number,question:'Onde está meu pedido?'});expect(ok.status).toBe(200);expect((await ok.json() as any).answer).toContain(order.number);const denied=await request('/api/chat',{lookupType:'email',identifier:'other@example.com',orderNumber:order.number,question:'Onde está meu pedido?'});expect(denied.status).toBe(404)});
});

describe('Padrão de respostas do chat de compra',()=>{
 const order={number:'TIO-TESTE',product:'Kit',status:'preparing',paid_at:now,due_at:now+5*DAY,dispatch_after:now+DAY,tracking_code:null,shipped_at:null,delivered_at:null,events:[{status:'preparing',description:'Pagamento confirmado. Pedido em preparação.',at:now}]};
 it('mapeia as perguntas mais comuns sem inventar rastreio',()=>{expect(classifyPurchaseQuestion('Qual o código de rastreio?')).toBe('tracking');expect(classifyPurchaseQuestion('Não recebi o e-mail')).toBe('email');expect(classifyPurchaseQuestion('Meu pedido atrasou')).toBe('delay');expect(classifyPurchaseQuestion('Quero trocar o endereço')).toBe('changes');expect(answerPurchaseQuestion('Qual o código de rastreio?',order,ORIGIN).answer).toContain('ainda não tem código');expect(answerPurchaseQuestion('Qual a previsão?',order,ORIGIN).answer).toContain('previsão registrada');expect(answerPurchaseQuestion('Quero cancelar',order,ORIGIN).answer).toContain('não é possível cancelar');});
 it('informa somente uma entrega confirmada pela base',()=>{const delivered={...order,status:'delivered',delivered_at:now+DAY};expect(answerPurchaseQuestion('Já foi entregue?',delivered,ORIGIN).answer).toContain('confirmada');expect(answerPurchaseQuestion('Já foi entregue?',order,ORIGIN).answer).toContain('ainda não foi confirmada')});
});

describe('Proteções de segurança',()=>{
 it('bloqueia arquivos internos e mapas de fonte',async()=>{for(const path of ['/.env','/.git/config','/server/index.js','/src/App.tsx','/assets/index.js.map','/.openai/hosting.json'])expect((await request(path)).status).toBe(404)});
 it('aplica cabeçalhos também nos erros',async()=>{for(const path of ['/api/health','/api/admin/settings']){const r=await request(path);expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");expect(r.headers.get('x-content-type-options')).toBe('nosniff');expect(r.headers.get('x-robots-tag')).toContain('noindex');expect(r.headers.get('strict-transport-security')).toContain('31536000')}});
 it('bloqueia agendador e webhook sem segredo',async()=>{expect((await request('/api/jobs/run',{})).status).toBe(401);expect((await request('/api/webhooks/zuckpay',payload())).status).toBe(401)});
 it('rejeita corpo inválido ou excessivo sem erro interno',async()=>{for(const raw of ['null','[]','{']){const r=await worker.fetch(new Request(ORIGIN+'/api/lookup',{method:'POST',headers:{Origin:ORIGIN},body:raw}),env,ctx);expect(r.status).toBe(400)}expect((await request('/api/lookup',{identifier:'x'.repeat(66000)})).status).toBe(413)});
 it('não interpreta SQL no identificador',async()=>{await notify(payload());const r=await request('/api/lookup',{lookupType:'order',identifier:"' OR 1=1 --"});expect((await r.json() as any).orders).toEqual([])});
});

it('reenvia checkout pendente com botão atual, link de pagamento e identidade da loja',async()=>{
 const admin=await login('admin@example.com');
 await request('/api/admin/catalog',{storeId:'loja-exemplo',storeSlug:'loja-exemplo',storeName:'Loja Exemplo',productCode:'CM-001',productName:'Produto Loja Exemplo'},admin);
 const checkout={checkout:{id:'checkout-retry-casa',email:'cliente@casa.test',nome:'Cliente Casa',product_code:'CM-001',checkout_url:'https://loja.example/pagamento?checkout=teste',pix_code:'000201'}};
 await notifyAt('/api/webhooks/checkout-started/loja-exemplo',checkout);
 const original:any=db.prepare("SELECT id FROM messages WHERE kind='checkout_started'").get();
 expect((await request('/api/admin/retry',{id:original.id},admin)).status).toBe(200);
 await drain();
 expect(sent).toHaveLength(2);
 expect(sent[1].html).toContain('Abrir pagamento por PIX');
 expect(sent[1].html).toContain('https://loja.example/pagamento?checkout=teste');
 expect(sent[1].html).toContain('Acompanhamento de pedidos');
});
