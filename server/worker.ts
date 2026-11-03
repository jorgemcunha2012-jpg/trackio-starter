import type {Env,Context} from './types';
import {HOUR,DAY,businessDeadline,nextBusinessDispatch,normalizeBravoPayment,normalizeClownPayment,normalizeSagacePayment,normalizePayment,normalizePhone,productName,productSource,statusLabel} from './domain';
import {checkoutEmail,emailDocument,orderEmail,sendEmail} from './email';
import {answerPurchaseQuestion} from './chat';
import {checkoutMessageJoin} from './sql';
const encoder=new TextEncoder();
const json=(v:any,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...headers}});
class HttpError extends Error{constructor(public status:number,message:string){super(message)}}
const token=()=>crypto.randomUUID()+crypto.randomUUID();
const ADMIN_SESSION_TTL=7*DAY;
const CHECKOUT_CLOCK_SKEW=5*60*1000;
// Recover the checkout id from checkout:<id>:started/recovery[:manual...] so
// SQLite can join by the checkout primary key instead of scanning every session.
// Uma compra só quita este checkout quando há referência explícita ou quando
// comprador, produto, loja e janela de pagamento concordam.
const paidCheckoutSql=`EXISTS (SELECT 1 FROM orders paid WHERE paid.email=c.email AND paid.product=c.product AND paid.store_id=c.store_id AND (paid.external_id=c.id OR (paid.created_at>=c.created_at AND paid.paid_at BETWEEN c.created_at-${CHECKOUT_CLOCK_SKEW} AND c.created_at+${DAY})))`;
async function checkoutIsPaid(env:Env,id:string){
 const row=await env.DB.prepare(`SELECT 1 AS paid FROM checkout_sessions c WHERE c.id=? AND (c.completed_at IS NOT NULL OR ${paidCheckoutSql})`).bind(id).first();
 return !!row;
}
function panelasReviewWindow(env:Env){
 const from=Date.parse(env.BRAVOPAY_PANELAS_REVIEW_FROM||''),to=Date.parse(env.BRAVOPAY_PANELAS_REVIEW_TO||'');
 return Number.isFinite(from)&&Number.isFinite(to)&&from<=to?{from,to}:null;
}
function checkoutUnderReview(env:Env,checkout:any){
 const window=panelasReviewWindow(env);
 return !!window&&checkout?.store_id==='panelas'&&Number(checkout.created_at)>=window.from&&Number(checkout.created_at)<=window.to&&!checkout.completed_at;
}
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s)))).map(v=>v.toString(16).padStart(2,'0')).join('');
async function hmac(secret:string,s:string){const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(s)))).map(v=>v.toString(16).padStart(2,'0')).join('');}
const equal=(a:string,b:string)=>{let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;};
export async function passwordHash(password:string,salt:string){const k=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);return Array.from(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:100000,hash:'SHA-256'},k,256))).map(v=>v.toString(16).padStart(2,'0')).join('');}
const admins=(env:Env)=>(env.ADMIN_EMAILS||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
async function readLimited(req:Request){
 if(Number(req.headers.get('content-length'))>65536)throw new HttpError(413,'Solicitação muito grande');
 const reader=req.body?.getReader();if(!reader)return '';const chunks:Uint8Array[]=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();throw new HttpError(413,'Solicitação muito grande')}chunks.push(value)}
 const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength}return new TextDecoder().decode(data);
}
async function body(req:Request){const raw=await readLimited(req);let parsed:any;try{parsed=JSON.parse(raw)}catch{throw new HttpError(400,'Dados inválidos')}if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new HttpError(400,'Dados inválidos');return parsed;}
type StoreProduct={storeId:string;storeSlug:string;storeName:string;product:string};
async function resolveStoreProduct(env:Env,source:unknown):Promise<StoreProduct>{
 const code=productSource(source),row:any=code?await env.DB.prepare('SELECT p.store_id,p.product_name,s.slug,s.name FROM product_catalog p JOIN stores s ON s.id=p.store_id WHERE p.source_code=?').bind(code).first():null;
 if(row)return {storeId:row.store_id,storeSlug:row.slug,storeName:row.name,product:row.product_name};
 return {storeId:'principal',storeSlug:'principal',storeName:'Trackio',product:productName(source)};
}
async function resolveRequestedStoreProduct(env:Env,storeSlug:string,source:unknown):Promise<StoreProduct>{
 const store:any=await env.DB.prepare('SELECT id,slug,name FROM stores WHERE slug=?').bind(storeSlug).first();
 if(!store)throw new HttpError(400,'Loja inválida');
 const raw=productSource(source),parts=raw.split(/[^A-Z0-9]+/).filter(Boolean);
 const candidates=[raw,...parts.reverse().flatMap(part=>[part,part.replace(/\d+$/,'')])].filter((value,index,values)=>value&&values.indexOf(value)===index);
 for(const code of candidates){
  const product:any=await env.DB.prepare('SELECT product_name FROM product_catalog WHERE store_id=? AND source_code=?').bind(store.id,code).first();
  if(product)return {storeId:store.id,storeSlug:store.slug,storeName:store.name,product:product.product_name};
 }
 throw new HttpError(422,'Produto não cadastrado para esta loja');
}
async function checkoutProductFallback(env:Env,email:string,paidAt:number):Promise<StoreProduct|null>{
 const session:any=await env.DB.prepare("SELECT c.store_id,c.product,s.slug,s.name FROM checkout_sessions c JOIN stores s ON s.id=c.store_id WHERE c.email=? AND c.completed_at IS NULL AND c.created_at BETWEEN ? AND ? ORDER BY c.created_at DESC LIMIT 1").bind(email,paidAt-DAY,paidAt).first();
 return session?{storeId:session.store_id,storeSlug:session.slug,storeName:session.name,product:session.product}:null;
}
async function lookupOrders(env:Env,kind:string,rawValue:unknown){
 const value=String(rawValue||'').trim();if(!value||value.length>254)throw new HttpError(400,'Informe um dado válido da compra');
 let condition='',args:string[]=[];
 if(kind==='email'){
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw new HttpError(400,'Informe um e-mail válido');
  condition='o.email=?';args=[value.toLowerCase()];
 }else if(kind==='phone'){
  if(!/^[+\d\s().-]+$/.test(value))throw new HttpError(400,'Informe o telefone com DDD');
  const phone=normalizePhone(value);if(!/^\d{10,15}$/.test(phone))throw new HttpError(400,'Informe o telefone com DDD');
  const national=phone.startsWith('55')&&(phone.length===12||phone.length===13)?phone.slice(2):phone;
  condition="REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(o.phone,'+',''),' ',''),'(',''),')',''),'-',''),'.','') IN (?,?)";args=[phone,national];
 }else if(kind==='cpf'){
  const cpf=value.replace(/[.\s-]/g,'');if(!/^\d{11}$/.test(cpf))throw new HttpError(400,'Informe os 11 dígitos do CPF');
  if(!env.SESSION_SECRET)throw new HttpError(503,'Consulta temporariamente indisponível');
  condition='o.cpf_hash=?';args=[await hmac(env.SESSION_SECRET,'cpf:'+cpf)];
 }else if(kind==='order'||kind==='tracking'){
  condition='o.'+(kind==='order'?'number':'tracking_code')+'=?';args=[value.toUpperCase().replace(/\s/g,'')];
 }else throw new HttpError(400,'Selecione um dado válido da compra');
 const rows=(await env.DB.prepare(`SELECT o.number,o.product,COALESCE(s.name,'Trackio') AS store_name,TRIM(o.name) AS buyer_name,o.email,o.phone,o.paid_at,o.dispatch_after,o.due_at,o.status,o.tracking_code,o.shipped_at,o.delivered_at FROM orders o LEFT JOIN stores s ON s.id=o.store_id WHERE ${condition} ORDER BY o.paid_at DESC LIMIT 100`).bind(...args).all()).results;
 const orders=[];for(const order of rows as any[]){const events=(await env.DB.prepare('SELECT status,description,at FROM events WHERE order_id=(SELECT id FROM orders WHERE number=?) ORDER BY at DESC LIMIT 20').bind(order.number).all()).results;orders.push({...order,id:order.number,events:events.map((event:any)=>({...event,description:event.description||statusLabel[event.status]||'Atualização do pedido'}))});}
 return orders;
}
async function config(env:Env){const rows=(await env.DB.prepare('SELECT key,value FROM settings').all()).results;const v=Object.fromEntries(rows.map((x:any)=>[x.key,x.value]));return {whatsapp:v.whatsapp||'',holidays:JSON.parse(v.holidays||'[]') as string[]};}
function origin(env:Env){return (env.APP_ORIGIN||'http://localhost:8080').replace(/\/$/,'')}
async function session(req:Request,env:Env){const cookie=req.headers.get('cookie')?.match(/(?:^|;\s*)trackio_session=([^;]+)/)?.[1];if(!cookie)return null;return env.DB.prepare('SELECT email,is_admin FROM sessions WHERE hash=? AND expires_at>?').bind(await digest(cookie),Date.now()).first<{email:string;is_admin:number}>();}
const isMaster=(s:{email:string},env:Env)=>admins(env).includes(s.email);
async function requireAdmin(req:Request,env:Env){const s=await session(req,env);if(!s||!s.is_admin)throw new HttpError(403,'Acesso restrito à equipe');return s;}
async function memberStores(env:Env,admin:{email:string}){if(isMaster(admin,env))return null;return (await env.DB.prepare('SELECT s.id,s.slug,s.name FROM stores s JOIN store_members m ON m.store_id=s.id WHERE m.email=? ORDER BY s.name').bind(admin.email).all()).results as any[];}
async function limited(env:Env,key:string,max:number,window:number){const now=Date.now(),bucket=Math.floor(now/window),k=await digest(key+':'+bucket);const row=await env.DB.prepare('INSERT INTO limits (key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(k,now+window).first<{count:number}>();if((row?.count||0)>max)throw new HttpError(429,'Muitas tentativas. Aguarde alguns minutos.');}
function messageStatement(env:Env,o:any,kind:string,due:number,whatsapp='',id=`${o.id}:${kind}`){const m=orderEmail(o,kind,origin(env),whatsapp);return env.DB.prepare('INSERT OR IGNORE INTO messages (id,order_id,kind,recipient,subject,html,status,due_at,attempts,created_at) VALUES (?,?,?,?,?,?,\'pending\',?,0,?)').bind(id,o.id,kind,o.email,m.subject,m.html,due,Date.now());}
async function trackingCode(env:Env){for(let attempt=0;attempt<8;attempt++){const values=new Uint32Array(1);crypto.getRandomValues(values);const code='BR'+String(values[0]%1000000000).padStart(9,'0');if(!await env.DB.prepare('SELECT id FROM orders WHERE tracking_code=?').bind(code).first())return code;}throw new Error('Não foi possível reservar um código de rastreio');}
export async function verifyWebhook(raw:string,signature:string,secret:string,now=Date.now()){
 const parts=Object.fromEntries(signature.split(',').map(s=>s.trim().split('=')));const timestamp=Number(parts.t);
 if(!/^\d+$/.test(parts.t||'')||!Number.isFinite(timestamp)||Math.abs(now/1000-timestamp)>300||!/^[a-f\d]{64}$/i.test(parts.v1||''))return false;
 return equal(await hmac(secret,`${parts.t}.${raw}`),parts.v1.toLowerCase());
}
async function webhook(req:Request,env:Env,ctx:Context,requestedStore=''){
 // A rota global recebe a ZuckPay diretamente. Rotas com loja (por exemplo,
 // /zuckpay/bike) recebem o encaminhamento autenticado da respectiva loja.
 // As duas assinaturas permanecem separadas para que um segredo não autorize
 // chamadas em toda a operação.
 // Lojas encaminhadas pelo próprio backend usam uma chave exclusiva, que é a
 // mesma usada pelo checkout iniciado. A rota global continua reservada ao
 // postback direto da ZuckPay.
 const secret=requestedStore?checkoutSecret(env,requestedStore):(env.ZUCKPAY_WEBHOOK_SECRET||env.WEBHOOK_SECRET);
 if(!secret)throw new HttpError(503,'Integração ainda não configurada');
 const raw=await readLimited(req);
 if(!await verifyWebhook(raw,req.headers.get('X-ZuckPay-Signature')||'',secret))throw new HttpError(401,'Assinatura inválida');
 let p:any;try{p=normalizePayment(JSON.parse(raw))}catch(e){throw new HttpError(400,(e as Error).message)}
 return receivePayment(env,ctx,p,'Zuck Pay',requestedStore);
}
async function receivePayment(env:Env,ctx:Context,p:any,actor:string,requestedStore=''){
 const now=Date.now();const existing:any=await env.DB.prepare('SELECT * FROM orders WHERE transaction_id=?').bind(p.id).first();
 if(!p.approved){
  if(existing&&['REFUNDED','REFUSED','CHARGEBACK','FAILED','CANCELLED'].includes(p.status))await transition(env,existing,'cancelled',actor);
  return json({received:true,ignored:!existing});
 }
 if(existing)return json({received:true,duplicate:true});
 if(p.paidAt>now+5*60000)throw new HttpError(400,'Confirmação no futuro');
 const sourceCode=productSource(p.productSource);
 const store=(actor==='ClownPay'||actor==='BravoPay'||actor==='SagacePay')&&requestedStore?(sourceCode?await resolveRequestedStoreProduct(env,requestedStore,p.productSource):null):(sourceCode?await resolveStoreProduct(env,p.productSource):await checkoutProductFallback(env,p.email,p.paidAt));
 if(!store)throw new HttpError(422,'Produto ausente na confirmação e não foi possível associar um checkout recente');
 if(requestedStore&&store.storeSlug!==requestedStore)throw new HttpError(400,'O produto não pertence a esta loja');
 const cfg=await config(env);const id=crypto.randomUUID(),dispatchAfter=nextBusinessDispatch(p.paidAt,cfg.holidays);const o={id,number:'TIO-'+crypto.randomUUID().replaceAll('-','').slice(0,20).toUpperCase(),email:p.email,name:p.name,product:p.product,paid_at:p.paidAt,dispatch_after:dispatchAfter,due_at:businessDeadline(p.paidAt,5,cfg.holidays),tracking_code:null};
 o.product=store.product;(o as any).store_id=store.storeId;(o as any).store_name=store.storeName;
 try{await env.DB.batch([
 env.DB.prepare('INSERT INTO orders (id,number,transaction_id,external_id,email,name,product,store_id,phone,cpf_hash,paid_at,dispatch_after,due_at,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,\'preparing\',?)').bind(id,o.number,p.id,p.externalId,p.email,p.name,o.product,(o as any).store_id,p.phone,p.cpf?.length===11&&env.SESSION_SECRET?await hmac(env.SESSION_SECRET,'cpf:'+p.cpf):null,p.paidAt,dispatchAfter,o.due_at,now),
 env.DB.prepare('INSERT INTO events (id,order_id,status,description,at,actor) VALUES (?,?,\'preparing\',\'Pagamento confirmado. Pedido em preparação.\',?,?)').bind(crypto.randomUUID(),id,p.paidAt,actor),
 env.DB.prepare('INSERT OR IGNORE INTO webhook_events (id,transaction_id,event,status,received_at) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),p.id,p.event,p.status,now),
 messageStatement(env,o,'confirmed',now,cfg.whatsapp),
 messageStatement(env,o,'payment_confirmed',Math.max(now,p.paidAt+10*60000),cfg.whatsapp),
 // Prefer the checkout id sent as external_id_client. If a gateway omits it,
 // cancel only recoveries for the same buyer, product and store that preceded
 // this confirmed payment.
 env.DB.prepare(`UPDATE checkout_sessions SET completed_at=? WHERE completed_at IS NULL AND store_id=? AND email=? AND product=? AND ((id<>'' AND id=?) OR (created_at BETWEEN ? AND ?))`).bind(now,(o as any).store_id,p.email,o.product,p.externalId,p.paidAt-DAY,p.paidAt+CHECKOUT_CLOCK_SKEW),
 env.DB.prepare("UPDATE messages SET status='cancelled',last_error='Pagamento confirmado antes da recuperação.' WHERE kind='checkout_recovery' AND status IN ('pending','sending','failed') AND EXISTS (SELECT 1 FROM checkout_sessions c WHERE c.completed_at=? AND c.email=? AND c.product=? AND c.store_id=? AND (messages.id='checkout:' || c.id || ':recovery' OR substr(messages.id,1,length('checkout:' || c.id || ':recovery:'))='checkout:' || c.id || ':recovery:'))").bind(now,p.email,o.product,(o as any).store_id)
 ]);}catch(e){const duplicate=await env.DB.prepare('SELECT id FROM orders WHERE transaction_id=?').bind(p.id).first();if(duplicate)return json({received:true,duplicate:true});throw e;}
 ctx.waitUntil(runJobs(env));return json({received:true});
}
async function clownWebhook(req:Request,env:Env,ctx:Context,requestedStore:string,webhookToken:string){
 if(requestedStore==='airfr'&&env.CLOWNPAY_AIRFR_TOKEN){
  if(!equal(webhookToken,env.CLOWNPAY_AIRFR_TOKEN))throw new HttpError(401,'Webhook inválido');
  const raw=await readLimited(req);let p:any;try{p=normalizeClownPayment(JSON.parse(raw))}catch(e){throw new HttpError(400,(e as Error).message)}
  return receivePayment(env,ctx,p,'ClownPay',requestedStore);
 }
 const secret=env.CLOWNPAY_WEBHOOK_SECRET||env.WEBHOOK_SECRET;
 if(!secret)throw new HttpError(503,'Integração ainda não configurada');
 const expected=await hmac(secret,`clownpay:${requestedStore}`);
 if(!equal(webhookToken,expected))throw new HttpError(401,'Webhook inválido');
 const raw=await readLimited(req);let p:any;try{p=normalizeClownPayment(JSON.parse(raw))}catch(e){throw new HttpError(400,(e as Error).message)}
 return receivePayment(env,ctx,p,'ClownPay',requestedStore);
}
async function clownEndpoint(env:Env,storeSlug:string){
 if(storeSlug==='airfr'&&env.CLOWNPAY_AIRFR_TOKEN)return `${origin(env)}/api/webhooks/clownpay/${storeSlug}/${env.CLOWNPAY_AIRFR_TOKEN}`;
 const secret=env.CLOWNPAY_WEBHOOK_SECRET||env.WEBHOOK_SECRET;
 return secret?`${origin(env)}/api/webhooks/clownpay/${storeSlug}/${await hmac(secret,`clownpay:${storeSlug}`)}`:'';
}
async function sagaceEndpoint(env:Env){
 const secret=env.CLOWNPAY_WEBHOOK_SECRET||env.WEBHOOK_SECRET;
 return secret?`${origin(env)}/api/webhooks/sagacepay/panelas/${await hmac(secret,'sagacepay:panelas')}`:'';
}
async function sagaceWebhook(req:Request,env:Env,ctx:Context,token:string){
 const secret=env.CLOWNPAY_WEBHOOK_SECRET||env.WEBHOOK_SECRET;
 if(!secret)throw new HttpError(503,'Integração ainda não configurada');
 if(!equal(token,await hmac(secret,'sagacepay:panelas')))throw new HttpError(401,'Webhook inválido');
 const raw=await readLimited(req);let p:any;
 try{p=normalizeSagacePayment(JSON.parse(raw))}catch(e){throw new HttpError(400,(e as Error).message)}
 return receivePayment(env,ctx,p,'SagacePay','panelas');
}
function bravoSecret(env:Env,storeSlug:string){
 if(storeSlug==='airfr'&&env.BRAVOPAY_AIRFR_SECRET)return env.BRAVOPAY_AIRFR_SECRET;
 // A operação de Panelas usa um segredo dedicado. Ele deve prevalecer sobre
 // entradas antigas do mapa compartilhado quando o webhook for renovado.
 if(storeSlug==='panelas'&&env.BRAVOPAY_WEBHOOK_SECRET)return env.BRAVOPAY_WEBHOOK_SECRET;
 try{
  const secrets=JSON.parse(env.BRAVOPAY_WEBHOOK_SECRETS||'{}');
  const secret=secrets&&typeof secrets==='object'?secrets[storeSlug]:null;
  if(typeof secret==='string'&&secret.length>=16&&secret.length<=500)return secret;
 }catch{}
 // Novas lojas usam o mapa nomeado, pois a BravoPay gera uma chave por webhook.
 return '';
}
function bravoSecrets(env:Env,storeSlug:string){
 const primary=bravoSecret(env,storeSlug);
 // A plr lec3 tem um segredo próprio. Aceitar ambos mantém a plr lec2
 // funcionando enquanto a nova subconta é preparada e testada.
 const secondary=storeSlug==='panelas'?env.BRAVOPAY_PANELAS_LEC3_SECRET:'';
 return [primary,secondary].filter((secret):secret is string=>typeof secret==='string'&&secret.length>0);
}
function bravoProductCode(env:Env,storeSlug:string,transaction:any){
 if(storeSlug==='airfr'){
  const productId=String(transaction?.product_id||'');
  if(productId!==env.BRAVOPAY_AIRFR_PRODUCT_ID)throw new HttpError(422,'Produto BravoPay não autorizado para esta loja');
  const declared=String(transaction?.metadata?.product_code||transaction?.metadata?.trackio_product_code||transaction?.product_code||'').trim().toUpperCase();
  if(declared&&declared!=='AF')throw new HttpError(422,'Código do produto diverge do cadastro BravoPay');
  return 'AF';
 }
 let stores:any;try{stores=JSON.parse(env.BRAVOPAY_PRODUCT_CODES_JSON||'{}')}catch{throw new HttpError(503,'Catálogo da BravoPay inválido')}
 const products=stores?.[storeSlug];if(!products)return '';
 const productId=String(transaction?.product_id||'');const code=products[productId];
 if(!productId||typeof code!=='string'||!code)throw new HttpError(422,'Produto BravoPay não autorizado para esta loja');
 const declared=String(transaction?.metadata?.product_code||transaction?.metadata?.trackio_product_code||transaction?.product_code||'').trim().toUpperCase();
 if(declared&&declared!==code.toUpperCase())throw new HttpError(422,'Código do produto diverge do cadastro BravoPay');
 return code;
}
async function bravoWebhook(req:Request,env:Env,ctx:Context,requestedStore:string){
 const secrets=bravoSecrets(env,requestedStore);
 if(!secrets.length)throw new HttpError(503,'Integração ainda não configurada');
 const raw=await readLimited(req);
 const signature=req.headers.get('BravoPay-Signature')||req.headers.get('X-Bravopay-Signature')||'';
 if(!(await Promise.all(secrets.map(secret=>verifyWebhook(raw,signature,secret)))).some(Boolean))throw new HttpError(401,'Assinatura inválida');
 let p:any;try{const event=JSON.parse(raw),mapped=bravoProductCode(env,requestedStore,event?.data);p=normalizeBravoPayment(event,mapped)}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,(e as Error).message)}
 return receivePayment(env,ctx,p,'BravoPay',requestedStore);
}
function checkoutSecret(env:Env,storeSlug=''){
 try{const secrets=JSON.parse(env.CHECKOUT_WEBHOOK_SECRETS||'{}'),secret=secrets&&typeof secrets==='object'?secrets[storeSlug]:null;if(typeof secret==='string'&&secret.length>=16&&secret.length<=500)return secret}catch{}
 // Uma loja pode receber uma chave própria sem substituir o mapa secreto
 // compartilhado. Ex.: loja-exemplo -> STORE_WEBHOOK_SECRET_LOJA_EXEMPLO.
 const key='STORE_WEBHOOK_SECRET_'+storeSlug.replace(/[^a-z0-9]/gi,'_').toUpperCase();
 const direct=env[key];if(typeof direct==='string'&&direct.length>=16&&direct.length<=500)return direct;
 return env.WEBHOOK_SECRET||'';
}
async function checkoutStarted(req:Request,env:Env,ctx:Context,requestedStore=''){
 const secret=checkoutSecret(env,requestedStore);if(!secret)throw new HttpError(503,'Integração ainda não configurada');
 const raw=await readLimited(req);
 if(!await verifyWebhook(raw,req.headers.get('X-ZuckPay-Signature')||'',secret))throw new HttpError(401,'Assinatura inválida');
 return receiveCheckoutStarted(raw,env,ctx,requestedStore);
}
async function checkoutStartedToken(req:Request,env:Env,ctx:Context,requestedStore:string,webhookToken:string){
 // A Inox Home usa uma URL-capacidade própria. Mantemos o token derivado
 // para as demais lojas, sem invalidar endpoints que já estão em operação.
 const dedicatedToken=requestedStore==='panelas'?env.CHECKOUT_STARTED_PANELAS_TOKEN:undefined;
 const secret=env.CHECKOUT_STARTED_TOKEN_SECRET;
 if(!dedicatedToken&&!secret)throw new HttpError(503,'Integração ainda não configurada');
 const expected=dedicatedToken||await hmac(secret!,`checkout-started:${requestedStore}`);
 if(!equal(webhookToken,expected))throw new HttpError(401,'Webhook inválido');
 return receiveCheckoutStarted(await readLimited(req),env,ctx,requestedStore);
}
async function receiveCheckoutStarted(raw:string,env:Env,ctx:Context,requestedStore=''){
 let b:any;try{b=JSON.parse(raw)}catch{throw new HttpError(400,'Dados inválidos')}
 const checkout=b.checkout||b.transaction||b;
 const id=String(checkout.id||b.checkout_id||b.transaction_id||'').trim().slice(0,200);
 const email=String(checkout.email||b.email||'').trim().toLowerCase();
 const name=String(checkout.nome||checkout.name||b.nome||b.name||'Cliente').replace(/[\r\n]+/g,' ').trim().slice(0,150);
 const source=checkout.product_code||checkout.code||checkout.product_name||checkout.product||b.product_code||b.code||b.product_name||b.product;
 const sourceCode=productSource(source);
 if(!sourceCode)throw new HttpError(400,'Checkout iniciado sem produto');
 const store=requestedStore
  ?await resolveRequestedStoreProduct(env,requestedStore,sourceCode)
  :await resolveStoreProduct(env,sourceCode),product=store.product;
 const checkoutUrl=String(checkout.checkout_url||checkout.payment_url||checkout.url||b.checkout_url||b.payment_url||b.url||'').trim();
 const pixCode=String(checkout.pix_code||checkout.pix_copy_paste||checkout.pix_payload||checkout.br_code||checkout.pix?.copy_paste||checkout.pix?.code||b.pix_code||b.pix_copy_paste||b.pix_payload||b.br_code||b.pix?.copy_paste||b.pix?.code||'').replace(/\s+/g,'').slice(0,4096);
 const pixQrCandidate=String(checkout.pix_qr_code_url||checkout.qr_code_url||checkout.qrcode_url||checkout.pix?.qr_code_url||checkout.pix?.qrcode_url||b.pix_qr_code_url||b.qr_code_url||b.qrcode_url||b.pix?.qr_code_url||b.pix?.qrcode_url||'').trim();
 let pixQrCodeUrl='';try{const url=new URL(pixQrCandidate);if(url.protocol==='https:'&&!url.username&&!url.password&&pixQrCandidate.length<=2000)pixQrCodeUrl=url.toString()}catch{pixQrCodeUrl=''}
 if(!id||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!product||!/^https:\/\//i.test(checkoutUrl)||checkoutUrl.length>2000)throw new HttpError(400,'Checkout iniciado inválido');
 if(requestedStore&&store.storeSlug!==requestedStore)throw new HttpError(400,'O produto não pertence a esta loja');
 const now=Date.now(),existing=await env.DB.prepare('SELECT id FROM checkout_sessions WHERE id=?').bind(id).first();
 if(existing)return json({received:true,duplicate:true});
 const alreadyPaid=!!await env.DB.prepare('SELECT 1 FROM orders WHERE external_id=? AND email=? AND product=? AND store_id=? LIMIT 1').bind(id,email,product,store.storeId).first();
 const initial=checkoutEmail({name,product,pix_code:pixCode,pix_qr_code_url:pixQrCodeUrl,checkout_url:checkoutUrl,store_id:store.storeId,storeSlug:store.storeSlug},origin(env));
 const recovery=checkoutEmail({name,product,pix_code:pixCode,pix_qr_code_url:pixQrCodeUrl,checkout_url:checkoutUrl,store_id:store.storeId,storeSlug:store.storeSlug},origin(env),true);
 try{await env.DB.batch([
  env.DB.prepare('INSERT INTO checkout_sessions (id,email,name,product,checkout_url,pix_code,pix_qr_code_url,store_id,created_at,completed_at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(id,email,name,product,checkoutUrl,pixCode||null,pixQrCodeUrl||null,store.storeId,now,alreadyPaid?now:null),
  ...(!alreadyPaid?[
  env.DB.prepare("INSERT OR IGNORE INTO messages (id,order_id,kind,recipient,subject,html,status,due_at,attempts,created_at) VALUES (?,?,?, ?,?,?, 'pending',?,0,?)").bind(`checkout:${id}:started`,null,'checkout_started',email,initial.subject,initial.html,now,now),
  env.DB.prepare("INSERT OR IGNORE INTO messages (id,order_id,kind,recipient,subject,html,status,due_at,attempts,created_at) VALUES (?,?,?, ?,?,?, 'pending',?,0,?)").bind(`checkout:${id}:recovery`,null,'checkout_recovery',email,recovery.subject,recovery.html,now+2*HOUR,now)
  ]:[])
 ]);}catch(e){if(await env.DB.prepare('SELECT id FROM checkout_sessions WHERE id=?').bind(id).first())return json({received:true,duplicate:true});throw e;}
 if(!alreadyPaid)ctx.waitUntil(runJobs(env));return json({received:true,already_paid:alreadyPaid});
}
async function transition(env:Env,o:any,next:string,actor:string){
 const now=Date.now();const allowed:Record<string,string[]>={in_transit:['preparing','attention'],out_for_delivery:['in_transit'],delivered:['in_transit','out_for_delivery','attention'],cancelled:['preparing','in_transit','out_for_delivery','attention'],attention:['preparing','in_transit','out_for_delivery']};
 if(!allowed[next]?.includes(o.status))throw new HttpError(409,'Essa mudança não está disponível para a situação atual');
 if(next==='in_transit'&&o.shipped_at)throw new HttpError(409,'O envio já foi confirmado');
 if(next==='in_transit'&&now<o.dispatch_after)throw new HttpError(409,'O código será liberado a partir de 24 horas da confirmação');
 if(next==='delivered'&&!o.shipped_at)throw new HttpError(409,'Confirme o envio antes de confirmar a entrega');
 const cfg=await config(env);const tracking=next==='in_transit'?await trackingCode(env):o.tracking_code;
 const kind=next==='in_transit'?'shipped':next;const updated={...o,tracking_code:tracking};const mail=orderEmail(updated,kind,origin(env),cfg.whatsapp);const guard='EXISTS (SELECT 1 FROM orders WHERE id=? AND status=?)';
 const statements=[
 env.DB.prepare(`INSERT OR IGNORE INTO events (id,order_id,status,description,at,actor) SELECT ?,?,?,?,?,? WHERE ${guard}`).bind(`${o.id}:${next}`,o.id,next,next==='in_transit'?'Envio confirmado pela equipe.':next==='delivered'?'Entrega confirmada pela equipe.':statusLabel[next],now,actor,o.id,o.status),
 env.DB.prepare(`INSERT OR IGNORE INTO messages (id,order_id,kind,recipient,subject,html,status,due_at,attempts,created_at) SELECT ?,?,?,?,?,?,'pending',?,0,? WHERE ${guard}`).bind(`${o.id}:${kind}`,o.id,kind,o.email,mail.subject,mail.html,now,now,o.id,o.status)
 ];
 if(['delivered','cancelled'].includes(next))statements.push(env.DB.prepare("UPDATE messages SET status='cancelled' WHERE order_id=? AND status IN ('pending','failed') AND kind IN ('confirmed','payment_confirmed','shipped','attention','out_for_delivery')").bind(o.id));
 statements.push(env.DB.prepare('UPDATE orders SET status=?,tracking_code=?,shipped_at=CASE WHEN ?=\'in_transit\' THEN ? ELSE shipped_at END,delivered_at=CASE WHEN ?=\'delivered\' THEN ? ELSE delivered_at END WHERE id=? AND status=?').bind(next,tracking,next,now,next,now,o.id,o.status));
 await env.DB.batch(statements);
}
async function automaticDispatch(env:Env,o:any){
 const now=Date.now(),tracking=await trackingCode(env),cfg=await config(env);
 const updated:any=await env.DB.prepare("UPDATE orders SET status='out_for_delivery',tracking_code=?,shipped_at=? WHERE id=? AND status='preparing' AND dispatch_after<=? RETURNING *").bind(tracking,now,o.id,now).first();
 if(!updated)return;
 const mail=orderEmail(updated,'out_for_delivery',origin(env),cfg.whatsapp);
 await env.DB.batch([
  env.DB.prepare('INSERT OR IGNORE INTO events (id,order_id,status,description,at,actor) VALUES (?,?,?,?,?,?)').bind(`${updated.id}:out_for_delivery`,updated.id,'out_for_delivery','Pedido enviado automaticamente no próximo dia útil.',now,'Programação Trackio'),
  env.DB.prepare("INSERT OR IGNORE INTO messages (id,order_id,kind,recipient,subject,html,status,due_at,attempts,created_at) VALUES (?,?,?,?,?,?, 'pending',?,0,?)").bind(`${updated.id}:out_for_delivery`,updated.id,'out_for_delivery',updated.email,mail.subject,mail.html,now,now)
 ]);
}
async function demoOrders(env:Env){
 const email='teste.trackio@exemplo.com',existing=(await env.DB.prepare("SELECT number,status,tracking_code FROM orders WHERE transaction_id LIKE 'demo-chat-%' ORDER BY paid_at DESC LIMIT 3").all()).results;
 if(existing.length)return {email,orders:existing};
 const now=Date.now(),cfg=await config(env),phone='5585999999999';
 const make=async(status:string,paidAt:number,shippedAt:number|null,deliveredAt:number|null)=>{
  const id=crypto.randomUUID(),number='TIO-TESTE-'+crypto.randomUUID().replaceAll('-','').slice(0,10).toUpperCase(),tracking=status==='preparing'?null:await trackingCode(env),due=businessDeadline(paidAt,5,cfg.holidays);
  const events=[{status:'preparing',description:'Pagamento de demonstração confirmado. Pedido em preparação.',at:paidAt},{status:'in_transit',description:'Envio de demonstração confirmado pela equipe.',at:shippedAt},{status:'delivered',description:'Entrega de demonstração confirmada pela equipe.',at:deliveredAt}].filter(event=>event.at!==null);
  await env.DB.batch([env.DB.prepare("INSERT INTO orders (id,number,transaction_id,external_id,email,name,product,phone,paid_at,dispatch_after,due_at,status,tracking_code,shipped_at,delivered_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,number,'demo-chat-'+id,'demo',email,'Cliente de demonstração','Pedido de demonstração Trackio',phone,paidAt,paidAt+DAY,due,status,tracking,shippedAt,deliveredAt,now),...events.map(event=>env.DB.prepare('INSERT INTO events (id,order_id,status,description,at,actor) VALUES (?,?,?,?,?,?)').bind(crypto.randomUUID(),id,event.status,event.description,event.at,'Demonstração Trackio'))]);
  return {number,status,tracking_code:tracking};
 };
 const orders=[await make('preparing',now-26*HOUR,null,null),await make('in_transit',now-3*DAY,now-2*DAY,null),await make('delivered',now-8*DAY,now-7*DAY,now-4*DAY)];
 return {email,orders};
}
function checkoutMessageId(id:string){
 const match=/^checkout:(.*):(started|recovery)(?::.*)?$/.exec(id);
 return match?{checkoutId:match[1],reminder:match[2]==='recovery'}:null;
}
async function checkoutMessage(env:Env,id:string){
 const parsed=checkoutMessageId(id);
 if(!parsed)return null;
 const checkout:any=await env.DB.prepare('SELECT id,email,name,product,checkout_url,pix_code,pix_qr_code_url,store_id,created_at,completed_at FROM checkout_sessions WHERE id=?').bind(parsed.checkoutId).first();
 if(!checkout)return null;
 const mail=checkoutEmail({name:checkout.name,product:checkout.product,checkout_url:checkout.checkout_url||undefined,pix_code:checkout.pix_code||undefined,pix_qr_code_url:checkout.pix_qr_code_url||undefined,store_id:checkout.store_id},origin(env),parsed.reminder);
 return {checkout,mail,reminder:parsed.reminder};
}
export async function runJobs(env:Env){
 if(!env.DB)return;
 const now=Date.now();
 const dispatches=(await env.DB.prepare("SELECT * FROM orders WHERE status='preparing' AND dispatch_after<=? LIMIT 30").bind(now).all()).results;
 for(const o of dispatches)await automaticDispatch(env,o);
 // An overdue forecast never becomes proof of delivery.
 const overdue=(await env.DB.prepare("SELECT * FROM orders WHERE due_at<? AND status IN ('preparing','in_transit','out_for_delivery') LIMIT 30").bind(now).all()).results;
 for(const o of overdue)await transition(env,o,'attention','Prazo de entrega');
 const reviewWindow=panelasReviewWindow(env);
 if(reviewWindow&&now<=reviewWindow.to+DAY)await env.DB.prepare("UPDATE messages SET status='cancelled',last_error='Lembrete suspenso: confirmação da BravoPay em conciliação.' WHERE kind='checkout_recovery' AND status IN ('pending','failed') AND EXISTS (SELECT 1 FROM checkout_sessions c WHERE c.store_id='panelas' AND c.created_at BETWEEN ? AND ? AND (messages.id='checkout:' || c.id || ':recovery' OR substr(messages.id,1,length('checkout:' || c.id || ':recovery:'))='checkout:' || c.id || ':recovery:'))").bind(reviewWindow.from,reviewWindow.to).run();
 if(!env.RESEND_API_KEY||!env.EMAIL_FROM)return;
 const queue=(await env.DB.prepare("SELECT id FROM messages WHERE (status='pending' AND due_at<=?) OR (status='sending' AND locked_at<?) ORDER BY due_at LIMIT 20").bind(now,now-120000).all()).results;
 for(const row of queue){
 const m:any=await env.DB.prepare("UPDATE messages SET status='sending',locked_at=?,first_attempt_at=COALESCE(first_attempt_at,?),attempts=attempts+1 WHERE id=? AND ((status='pending' AND due_at<=?) OR (status='sending' AND locked_at<?)) RETURNING *").bind(now,now,row.id,now,now-120000).first();if(!m)continue;
 // Resend guarantees its idempotency key for 24h. Never retry an uncertain send beyond that window.
 if(m.attempts>1&&now-m.first_attempt_at>23*HOUR){await env.DB.prepare("UPDATE messages SET status='failed',last_error='Prazo de repetição segura encerrado. Confira no provedor antes de reenviar.' WHERE id=?").bind(m.id).run();continue;}
 if(m.order_id){const o:any=await env.DB.prepare('SELECT status,store_id FROM orders WHERE id=?').bind(m.order_id).first();m.store_id=o?.store_id;if(['cancelled','delivered'].includes(o?.status)&&!['cancelled','delivered'].includes(m.kind)){await env.DB.prepare("UPDATE messages SET status='cancelled' WHERE id=?").bind(m.id).run();continue;}}
 if(m.kind==='checkout_recovery'||m.kind==='checkout_started'){
  const refreshed=await checkoutMessage(env,m.id);
  if(!refreshed||await checkoutIsPaid(env,refreshed.checkout.id)){await env.DB.prepare("UPDATE messages SET status='cancelled',last_error='Pagamento já confirmado ou checkout indisponível.' WHERE id=?").bind(m.id).run();continue;}
  m.store_id=refreshed.checkout.store_id;
  if(m.kind==='checkout_recovery'&&checkoutUnderReview(env,refreshed.checkout)){await env.DB.prepare("UPDATE messages SET status='cancelled',last_error='Lembrete suspenso: confirmação da BravoPay em conciliação.' WHERE id=?").bind(m.id).run();continue;}
  if(m.kind==='checkout_recovery'){m.subject=refreshed.mail.subject;m.html=refreshed.mail.html;await env.DB.prepare('UPDATE messages SET subject=?,html=? WHERE id=?').bind(refreshed.mail.subject,refreshed.mail.html,m.id).run();}
 }
 try{const providerId=await sendEmail(env,m);await env.DB.prepare("UPDATE messages SET status='sent',provider_id=?,sent_at=?,last_error=NULL WHERE id=?").bind(providerId,Date.now(),m.id).run();}
 catch(e:any){const retry=e.retryable!==false&&m.attempts<5;await env.DB.prepare('UPDATE messages SET status=?,due_at=?,last_error=? WHERE id=?').bind(retry?'pending':'failed',now+Math.min(60,2**m.attempts)*60000,e.message,m.id).run();}
 }
 await env.DB.batch([env.DB.prepare('DELETE FROM limits WHERE expires_at<?').bind(now),env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(now),env.DB.prepare('DELETE FROM challenges WHERE expires_at<?').bind(now-DAY)]);
}
async function handle(req:Request,env:Env,ctx:Context):Promise<Response>{
 const url=new URL(req.url),path=url.pathname,now=Date.now();
 if(path==='/api/health')return json({ok:true});
 if(!path.startsWith('/api/')){
 if(path.split('/').some(p=>p.startsWith('.'))||/^\/(?:server|src|db|drizzle|node_modules)(?:\/|$)/.test(path)||/\.(?:map|sql|toml|jsonc|ts|tsx)$/.test(path)||/^\/(?:package(?:-lock)?\.json|README\.md)$/.test(path))return new Response('Not found',{status:404});
 if(path==='/admin')return env.ASSETS.fetch(new Request(new URL('/',url),req));
 const asset=await env.ASSETS.fetch(req);if(asset.status!==404)return asset;
 return env.ASSETS.fetch(new Request(new URL('/index.html',url),req));
 }
 if(!env.DB)throw new HttpError(503,'Serviço temporariamente indisponível');
 const paymentWebhook=path.match(/^\/api\/webhooks\/zuckpay(?:\/([a-z0-9-]{1,64}))?$/),checkoutWebhook=path.match(/^\/api\/webhooks\/checkout-started(?:\/([a-z0-9-]{1,64}))?$/),checkoutTokenWebhook=path.match(/^\/api\/webhooks\/checkout-started\/([a-z0-9-]{1,64})\/([a-f\d]{64})$/),clownPaymentWebhook=path.match(/^\/api\/webhooks\/clownpay\/([a-z0-9-]{1,64})\/([a-f\d]{64})$/),bravoPaymentWebhook=path.match(/^\/api\/webhooks\/bravopay\/([a-z0-9-]{1,64})$/),sagacePaymentWebhook=path.match(/^\/api\/webhooks\/sagacepay\/panelas\/([a-f\d]{64})$/);
 if(paymentWebhook&&req.method==='POST')return webhook(req,env,ctx,paymentWebhook[1]||'');
 if(checkoutTokenWebhook&&req.method==='POST')return checkoutStartedToken(req,env,ctx,checkoutTokenWebhook[1],checkoutTokenWebhook[2]);
 if(checkoutWebhook&&req.method==='POST')return checkoutStarted(req,env,ctx,checkoutWebhook[1]||'');
 if(clownPaymentWebhook&&req.method==='POST')return clownWebhook(req,env,ctx,clownPaymentWebhook[1],clownPaymentWebhook[2]);
 if(bravoPaymentWebhook&&req.method==='POST')return bravoWebhook(req,env,ctx,bravoPaymentWebhook[1]);
 if(sagacePaymentWebhook&&req.method==='POST')return sagaceWebhook(req,env,ctx,sagacePaymentWebhook[1]);
 if(path==='/api/jobs/run'&&req.method==='POST'){if(!env.JOBS_SECRET||!equal(req.headers.get('authorization')||'',`Bearer ${env.JOBS_SECRET}`))throw new HttpError(401,'Não autorizado');await runJobs(env);return json({ok:true});}
 if(req.method!=='GET'&&req.headers.get('origin')!==url.origin)throw new HttpError(403,'Origem inválida');
 if(path==='/api/public-config'&&req.method==='GET'){const cfg=await config(env);return json({whatsapp:cfg.whatsapp});}
 if(path==='/api/auth/admin'&&req.method==='POST'){
 if(!env.ADMIN_PASSWORD_HASH||!env.ADMIN_PASSWORD_SALT)throw new HttpError(503,'Acesso administrativo em configuração');
 await limited(env,'admin-ip:'+req.headers.get('CF-Connecting-IP'),10,15*60000);
 const b=await body(req),email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'');
 if(password.length>256)throw new HttpError(400,'Credenciais inválidas');
 const master=admins(env).includes(email);let valid=false;
 if(master)valid=equal(await passwordHash(password,env.ADMIN_PASSWORD_SALT),env.ADMIN_PASSWORD_HASH);
 else {const user:any=await env.DB.prepare("SELECT password_hash,password_salt FROM users WHERE email=? AND status='active'").bind(email).first();if(user)valid=equal(await passwordHash(password,user.password_salt),user.password_hash);}
 if(!valid)throw new HttpError(401,'E-mail ou senha incorretos');
 const t=token();await env.DB.prepare('INSERT INTO sessions (hash,email,expires_at,is_admin) VALUES (?,?,?,1)').bind(await digest(t),email,now+ADMIN_SESSION_TTL).run();
 return json({email,admin:true,master},200,{'Set-Cookie':`trackio_session=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ADMIN_SESSION_TTL/1000}${url.protocol==='https:'?'; Secure':''}`});
 }
 if(['/api/auth/request','/api/auth/verify'].includes(path))throw new HttpError(410,'Consulte sua compra diretamente, sem código por e-mail.');
 if(path==='/api/lookup'&&req.method==='POST'){
 await limited(env,'lookup-ip:'+req.headers.get('CF-Connecting-IP'),120,15*60000);
 const b=await body(req),orders=await lookupOrders(env,String(b.lookupType||''),b.identifier);
 if(!orders.length)await limited(env,'lookup-misses:'+req.headers.get('CF-Connecting-IP'),10,15*60000);
 return json({orders});
 }
 if(path==='/api/chat'&&req.method==='POST'){
  await limited(env,'chat-ip:'+req.headers.get('CF-Connecting-IP'),30,15*60000);
  const b=await body(req),question=String(b.question||'').trim();
  if(!question||question.length>600)throw new HttpError(400,'Escreva uma pergunta de até 600 caracteres');
  const orders=await lookupOrders(env,String(b.lookupType||''),b.identifier);
  const order=orders.find((item:any)=>item.number===String(b.orderNumber||''));
  if(!order)throw new HttpError(404,'Não localizei essa compra nos dados informados');
  return json(answerPurchaseQuestion(question,order,origin(env)));
 }
 if(path==='/api/auth/logout'&&req.method==='POST'){const t=req.headers.get('cookie')?.match(/(?:^|;\s*)trackio_session=([^;]+)/)?.[1];if(t)await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(await digest(t)).run();return json({ok:true},200,{'Set-Cookie':'trackio_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure'});}
 const s=await session(req,env);if(!s)throw new HttpError(401,'Acesse com seu e-mail para continuar');
 if(path==='/api/me'&&req.method==='GET')return json({email:s.email,admin:!!s.is_admin,master:isMaster(s,env)});
 if(path==='/api/orders'&&req.method==='GET'){
 const orders=(await env.DB.prepare("SELECT o.id,o.number,o.product,COALESCE(st.name,'Trackio') AS store_name,o.paid_at,o.dispatch_after,o.due_at,o.status,o.tracking_code,o.shipped_at,o.delivered_at FROM orders o LEFT JOIN stores st ON st.id=o.store_id WHERE o.email=? ORDER BY o.paid_at DESC LIMIT 100").bind(s.email).all()).results;
 const events=(await env.DB.prepare('SELECT e.order_id,e.status,e.description,e.at FROM events e JOIN orders o ON e.order_id=o.id WHERE o.email=? ORDER BY e.at DESC LIMIT 500').bind(s.email).all()).results;
 return json({orders:orders.map((o:any)=>({...o,events:events.filter((e:any)=>e.order_id===o.id)}))});
 }
 if(path.startsWith('/api/admin/')){
 const admin=await requireAdmin(req,env);
 const master=isMaster(admin,env);
 const memberStoreRows=await memberStores(env,admin),memberIds=memberStoreRows===null?null:memberStoreRows.map((store:any)=>String(store.id));
 if(path==='/api/admin/email-preview'&&req.method==='POST'){
  if(!master)throw new HttpError(403,'Esta ação é exclusiva do administrador master');
  const input=await body(req),recipient=String(input.recipient||'').trim().toLowerCase();
  if(recipient.length>254||!/^\S+@\S+\.\S+$/.test(recipient))throw new HttpError(400,'Informe um e-mail válido');
  const subject='Prévia de e-mail Trackio';
  const html=emailDocument('Prévia de e-mail','<p>Esta é uma prévia de teste. Nenhuma compra ou cobrança foi criada.</p>',origin(env));
  const providerId=await sendEmail(env,{id:`preview:${crypto.randomUUID()}`,recipient,subject,html});
  return json({ok:true,providerId,recipient,subject});
 }
 if(path==='/api/admin/users'&&req.method==='GET'){
  if(!master)throw new HttpError(403,'Somente o administrador master pode ver contas');
  const users=(await env.DB.prepare("SELECT u.email,u.status,u.created_at,m.role,s.id AS store_id,s.slug AS store_slug,s.name AS store_name FROM users u LEFT JOIN store_members m ON m.email=u.email LEFT JOIN stores s ON s.id=m.store_id ORDER BY u.email,s.name").all()).results;
  return json({users});
 }
 if(path==='/api/admin/users'&&req.method==='POST'){
  if(!master)throw new HttpError(403,'Somente o administrador master pode criar contas');
  const b=await body(req),email=String(b.email||'').trim().toLowerCase(),password=String(b.password||''),storeId=String(b.storeId||'').trim().toLowerCase(),storeSlug=String(b.storeSlug||'').trim().toLowerCase(),storeName=String(b.storeName||'').replace(/[\r\n]+/g,' ').trim().slice(0,100);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||password.length>256||!/^[a-z0-9-]{1,64}$/.test(storeId)||!/^[a-z0-9-]{1,64}$/.test(storeSlug)||!storeName)throw new HttpError(400,'Informe e-mail, senha e dados válidos da loja');
  const slugOwner:any=await env.DB.prepare('SELECT id FROM stores WHERE slug=?').bind(storeSlug).first();if(slugOwner&&slugOwner.id!==storeId)throw new HttpError(409,'Esta slug já pertence a outra loja');
  const exists:any=await env.DB.prepare('SELECT email FROM users WHERE email=?').bind(email).first();if(exists)throw new HttpError(409,'Já existe uma conta com este e-mail');
  const salt=token(),hash=await passwordHash(password,salt);
  await env.DB.batch([env.DB.prepare('INSERT INTO users (email,password_hash,password_salt,status,created_at) VALUES (?,?,?,\'active\',?)').bind(email,hash,salt,now),env.DB.prepare('INSERT OR IGNORE INTO stores (id,slug,name,created_at) VALUES (?,?,?,?)').bind(storeId,storeSlug,storeName,now),env.DB.prepare('UPDATE stores SET slug=?,name=? WHERE id=?').bind(storeSlug,storeName,storeId),env.DB.prepare('INSERT INTO store_members (store_id,email,role,created_at) VALUES (?,?,\'owner\',?)').bind(storeId,email,now)]);
  return json({ok:true,email,store:{id:storeId,slug:storeSlug,name:storeName}});
 }
 if(path==='/api/admin/overview'&&req.method==='GET'){
 const q=(url.searchParams.get('q')||'').slice(0,200),storeSlug=(url.searchParams.get('store')||'').toLowerCase();const page=Math.max(0,Number(url.searchParams.get('page'))||0);const query='%'+q+'%',store=storeSlug?await env.DB.prepare('SELECT id FROM stores WHERE slug=?').bind(storeSlug).first<any>():null;
 if(storeSlug&&!store)throw new HttpError(400,'Loja inválida');
 if(!master&&store&&!(memberIds||[]).includes(String(store.id)))throw new HttpError(403,'Esta loja não pertence à sua conta');
 const scope=!master?`o.store_id IN (${(memberIds||[]).map(()=>'?').join(',')||"''"})`:'';const filters:string[]=[];const args:any[]=[];
 if(q){filters.push('(o.number LIKE ? OR o.email LIKE ? OR o.tracking_code LIKE ? OR o.name LIKE ? OR o.product LIKE ?)');args.push(query,query,query,query,query)}
 if(store){filters.push('o.store_id=?');args.push(store.id)}
 if(scope){filters.push(scope);args.push(...(memberIds||[]))}
 const where=filters.length?filters.join(' AND '):'1=1';
 const orders=(await env.DB.prepare(`SELECT o.*,COALESCE(s.name,'Trackio') AS store_name FROM orders o LEFT JOIN stores s ON s.id=o.store_id WHERE ${where} ORDER BY o.paid_at DESC LIMIT 50 OFFSET ?`).bind(...args,page*50).all()).results;
 const stats=(await env.DB.prepare(`SELECT status,COUNT(*) AS count FROM orders o WHERE ${store?'o.store_id=?':!master?`o.store_id IN (${(memberIds||[]).map(()=>'?').join(',')||"''"})`:'1=1'} GROUP BY status`).bind(...(store?[store.id]:!master?(memberIds||[]):[])).all()).results;
 const stores=memberStoreRows===null?(await env.DB.prepare('SELECT id,slug,name FROM stores ORDER BY name').all()).results:memberStoreRows;
 return json({orders,stats,stores});
 }
 if(path==='/api/admin/catalog'&&req.method==='GET'){const stores=memberStoreRows===null?(await env.DB.prepare('SELECT id,slug,name FROM stores ORDER BY name').all()).results:memberStoreRows;const products=master?(await env.DB.prepare('SELECT p.source_code,p.product_name,s.slug AS store_slug,s.name AS store_name FROM product_catalog p JOIN stores s ON s.id=p.store_id ORDER BY s.name,p.product_name').all()).results:(await env.DB.prepare(`SELECT p.source_code,p.product_name,s.slug AS store_slug,s.name AS store_name FROM product_catalog p JOIN stores s ON s.id=p.store_id WHERE p.store_id IN (${(memberIds||[]).map(()=>'?').join(',')||"''"}) ORDER BY s.name,p.product_name`).bind(...(memberIds||[])).all()).results;return json({stores,products});}
 if(path==='/api/admin/catalog'&&req.method==='POST'){
  if(!master)throw new HttpError(403,'Esta configuração é exclusiva do administrador master');
 const b=await body(req),storeId=String(b.storeId||'').trim().toLowerCase(),storeSlug=String(b.storeSlug||'').trim().toLowerCase(),storeName=String(b.storeName||'').replace(/[\r\n]+/g,' ').trim().slice(0,100),code=productSource(b.productCode),name=String(b.productName||'').replace(/[\r\n]+/g,' ').trim().slice(0,200);
 if(!/^[a-z0-9-]{1,64}$/.test(storeId)||!/^[a-z0-9-]{1,64}$/.test(storeSlug)||!storeName||!code||!name)throw new HttpError(400,'Informe loja, código e nome completo do produto');
  const slugOwner:any=await env.DB.prepare('SELECT id FROM stores WHERE slug=?').bind(storeSlug).first();if(slugOwner&&slugOwner.id!==storeId)throw new HttpError(409,'Esta slug já pertence a outra loja');
  // D1 em produção aceita a forma INSERT OR ... de SQLite de modo mais
  // consistente do que a cláusula UPSERT com excluded nesta tabela legada.
  const createdAt=Date.now();
  await env.DB.prepare('INSERT OR IGNORE INTO stores (id,slug,name,created_at) VALUES (?,?,?,?)').bind(storeId,storeSlug,storeName,createdAt).run();
  await env.DB.prepare('UPDATE stores SET slug=?,name=? WHERE id=?').bind(storeSlug,storeName,storeId).run();
  await env.DB.prepare('INSERT OR REPLACE INTO product_catalog (source_code,store_id,product_name,created_at) VALUES (?,?,?,?)').bind(code,storeId,name,createdAt).run();
  return json({ok:true,storeId,storeSlug,productCode:code,productName:name});
 }
 if(path==='/api/admin/messages'&&req.method==='GET'){
  const q=(url.searchParams.get('q')||'').trim().slice(0,200),like='%'+q+'%',storeSlug=(url.searchParams.get('store')||'').toLowerCase(),store=storeSlug?await env.DB.prepare('SELECT id FROM stores WHERE slug=?').bind(storeSlug).first<any>():null;
  if(storeSlug&&!store)throw new HttpError(400,'Loja inválida');
  if(!master&&store&&!(memberIds||[]).includes(String(store.id)))throw new HttpError(403,'Esta loja não pertence à sua conta');
  const scope=store?` AND (o.store_id=? OR c.store_id=?)`:!master?` AND (o.store_id IN (${(memberIds||[]).map(()=>'?').join(',')||"''"}) OR c.store_id IN (${(memberIds||[]).map(()=>'?').join(',')||"''"}))`:'';
  const scopeArgs=store?[store.id,store.id]:!master?[...(memberIds||[]),...(memberIds||[])]:[];
  const rows=(await env.DB.prepare(`SELECT m.id,m.kind,m.recipient,m.subject,m.status,m.due_at,m.attempts,m.last_error,m.sent_at,m.created_at,o.number,COALESCE(o.name,c.name,'Checkout iniciado') AS buyer_name,COALESCE(o.email,c.email,m.recipient) AS buyer_email,COALESCE(o.product,c.product,'') AS product,c.store_id AS checkout_store_id,c.created_at AS checkout_created_at,c.completed_at AS checkout_completed_at,CASE WHEN c.id IS NOT NULL AND c.completed_at IS NULL AND NOT ${paidCheckoutSql} THEN 1 ELSE 0 END AS checkout_pending,CASE WHEN o.id IS NOT NULL OR EXISTS (SELECT 1 FROM orders buyer_order WHERE buyer_order.email=COALESCE(c.email,m.recipient) AND buyer_order.store_id=c.store_id) THEN 1 ELSE 0 END AS has_purchase FROM messages m LEFT JOIN orders o ON m.order_id=o.id LEFT JOIN checkout_sessions c ON ${checkoutMessageJoin} WHERE (?='' OR m.recipient LIKE ? OR m.subject LIKE ? OR COALESCE(o.name,c.name,'') LIKE ? OR COALESCE(o.email,c.email,'') LIKE ? OR COALESCE(o.number,'') LIKE ?)`+scope+" ORDER BY COALESCE(m.sent_at,m.due_at,m.created_at) DESC LIMIT 100").bind(q,like,like,like,like,like,...scopeArgs).all()).results as any[];
  for(const message of rows)message.payment_review=message.checkout_pending===1&&checkoutUnderReview(env,{store_id:message.checkout_store_id,created_at:message.checkout_created_at,completed_at:message.checkout_completed_at})?1:0;
  const grouped=new Map<string,any>();
  for(const message of rows){const key=String(message.buyer_email||message.recipient).toLowerCase();const group=grouped.get(key)||{key,name:message.buyer_name||'Comprador',email:message.buyer_email||message.recipient,messages:[]};group.messages.push(message);grouped.set(key,group)}
  const buyers=Array.from(grouped.values()).map(group=>{const tags:string[]=[];const purchased=group.messages.some((message:any)=>message.has_purchase===1);if(purchased)tags.push('purchased');if(group.messages.some((message:any)=>message.payment_review===1))tags.push('payment_review');else if(group.messages.some((message:any)=>message.checkout_pending===1))tags.push(purchased?'other_checkout_pending':'payment_pending');if(group.messages.some((message:any)=>message.status==='failed'))tags.push('email_failed');return {...group,latest:group.messages[0],tags};});
  return json({messages:rows,buyers});
 }
 const messageDetail=path.match(/^\/api\/admin\/messages\/([^/]{1,300})$/);
 if(messageDetail&&req.method==='GET'){
  const id=decodeURIComponent(messageDetail[1]);
  const memberScope=!master?` AND (o.store_id IN (${(memberIds||[]).map(()=>'?').join(',')||"''"}) OR c.store_id IN (${(memberIds||[]).map(()=>'?').join(',')||"''"}))`:'';
  const message=await env.DB.prepare(`SELECT m.id,m.kind,m.recipient,m.subject,m.html,m.status,m.due_at,m.attempts,m.last_error,m.sent_at,o.number,COALESCE(o.name,c.name,'Checkout iniciado') AS buyer_name,COALESCE(o.email,c.email,m.recipient) AS buyer_email,COALESCE(o.product,c.product,'') AS product FROM messages m LEFT JOIN orders o ON m.order_id=o.id LEFT JOIN checkout_sessions c ON ${checkoutMessageJoin} WHERE m.id=?`+memberScope).bind(id,...(!master?[...(memberIds||[]),...(memberIds||[])]:[])).first();
  if(!message)throw new HttpError(404,'E-mail não encontrado');
  return json({message});
 }
 if(path==='/api/admin/settings'&&req.method==='GET'){if(!master)throw new HttpError(403,'Esta configuração é exclusiva do administrador master');const cfg=await config(env),stores=(await env.DB.prepare('SELECT slug,name FROM stores ORDER BY name').all()).results as any[];return json({...cfg,integrations:{email:!!(env.RESEND_API_KEY&&env.EMAIL_FROM),webhook:!!env.WEBHOOK_SECRET,clownpay:!!(env.CLOWNPAY_WEBHOOK_SECRET||env.WEBHOOK_SECRET),bravopay:stores.some(store=>!!bravoSecret(env,store.slug)),sagacepay:!!(env.CLOWNPAY_WEBHOOK_SECRET||env.WEBHOOK_SECRET),access:!!env.SESSION_SECRET,scheduler:!!env.JOBS_SECRET},clownpayEndpoints:await Promise.all(stores.map(async store=>({slug:store.slug,name:store.name,url:await clownEndpoint(env,store.slug)}))),bravopayEndpoints:stores.map(store=>({slug:store.slug,name:store.name,url:`${origin(env)}/api/webhooks/bravopay/${store.slug}`,configured:!!bravoSecret(env,store.slug)})),sagacepayEndpoint:await sagaceEndpoint(env),sender:env.EMAIL_FROM||'',origin:origin(env)});}
 if(path==='/api/admin/settings'&&req.method==='POST'){if(!master)throw new HttpError(403,'Esta configuração é exclusiva do administrador master');const b=await body(req);const whatsapp=String(b.whatsapp||'').replace(/\D/g,'');if(whatsapp&&!/^\d{10,15}$/.test(whatsapp))throw new HttpError(400,'Informe o número com país e DDD');const holidays=Array.isArray(b.holidays)?b.holidays:[];if(holidays.length>100||holidays.some((d:any)=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)))throw new HttpError(400,'Datas inválidas');await env.DB.batch([env.DB.prepare('INSERT INTO settings (key,value) VALUES (\'whatsapp\',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(whatsapp),env.DB.prepare('INSERT INTO settings (key,value) VALUES (\'holidays\',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(JSON.stringify(holidays))]);return json({ok:true});}
 if(path==='/api/admin/checkout-recovery'&&req.method==='POST'){
  if(!master)throw new HttpError(403,'Esta ação é exclusiva do administrador master');
  await body(req);
  // Brasília has no daylight-saving time. The current local day starts at 03:00 UTC.
  const brasilia=new Date(now-3*HOUR),dayKey=brasilia.toISOString().slice(0,10),dayStart=Date.UTC(brasilia.getUTCFullYear(),brasilia.getUTCMonth(),brasilia.getUTCDate(),3),dayEnd=dayStart+DAY;
  const sessions=(await env.DB.prepare(`SELECT c.id,c.email,c.name,c.product,c.checkout_url,c.pix_code,c.pix_qr_code_url,c.store_id,c.created_at,c.completed_at FROM checkout_sessions c WHERE c.created_at>=? AND c.created_at<? AND c.completed_at IS NULL AND NOT ${paidCheckoutSql} AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.id='checkout:' || c.id || ':recovery:' || ?) AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.id='checkout:' || c.id || ':recovery' AND m.due_at>=c.created_at+?) LIMIT 100`).bind(dayStart,dayEnd,dayKey,2*HOUR).all()).results.filter((c:any)=>!checkoutUnderReview(env,c)) as any[];
  const statements=sessions.map(c=>{const m=checkoutEmail({name:c.name,product:c.product,checkout_url:c.checkout_url||undefined,pix_code:c.pix_code||undefined,pix_qr_code_url:c.pix_qr_code_url||undefined,store_id:c.store_id},origin(env),true);return env.DB.prepare("INSERT OR IGNORE INTO messages (id,order_id,kind,recipient,subject,html,status,due_at,attempts,created_at) VALUES (?,?,?, ?,?,?, 'pending',?,0,?)").bind(`checkout:${c.id}:recovery:${dayKey}`,null,'checkout_recovery',c.email,m.subject,m.html,now,now)});
  if(statements.length)await env.DB.batch(statements);
  await runJobs(env);
  const accepted=Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind='checkout_recovery' AND id LIKE ? AND status='sent'").bind(`checkout:%:recovery:${dayKey}`).first<any>())?.n||0);
  return json({ok:true,queued:statements.length,accepted});
 }
 if(path==='/api/admin/demo-orders'&&req.method==='POST'){if(!master)throw new HttpError(403,'Esta ação é exclusiva do administrador master');await body(req);return json(await demoOrders(env));}
 if(path==='/api/admin/transition'&&req.method==='POST'){if(!master)throw new HttpError(403,'Esta ação é exclusiva do administrador master');const b=await body(req);const o=await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(String(b.orderId||'')).first();if(!o)throw new HttpError(404,'Pedido não encontrado');await transition(env,o,String(b.status),admin.email);ctx.waitUntil(runJobs(env));return json({ok:true});}
 if(path==='/api/admin/retry'&&req.method==='POST'){
  if(!master)throw new HttpError(403,'Esta ação é exclusiva do administrador master');
  const b=await body(req),m:any=await env.DB.prepare('SELECT * FROM messages WHERE id=?').bind(String(b.id||'')).first();
  if(!m||!['failed','sent'].includes(m.status))throw new HttpError(409,'Mensagem indisponível para reenvio');
  if(m.order_id){
   const o:any=await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(m.order_id).first();
   if(!o)throw new HttpError(404,'Pedido não encontrado');
   if(['cancelled','delivered'].includes(o.status)&&!['cancelled','delivered'].includes(m.kind))throw new HttpError(409,'Mensagem não corresponde mais à situação do pedido');
   await messageStatement(env,o,m.kind,now,(await config(env)).whatsapp,crypto.randomUUID()).run();
  }else{
   const refreshed=await checkoutMessage(env,m.id);
   if(!refreshed)throw new HttpError(404,'Checkout não encontrado');
   if(await checkoutIsPaid(env,refreshed.checkout.id))throw new HttpError(409,'O pagamento já foi confirmado; não reenvie um aviso de PIX.');
   if(checkoutUnderReview(env,refreshed.checkout))throw new HttpError(409,'Pagamento desta tentativa ainda em conciliação; não reenvie um aviso de PIX.');
   const kind=refreshed.reminder?'checkout_recovery':'checkout_started';
   await env.DB.prepare("INSERT INTO messages (id,order_id,kind,recipient,subject,html,status,due_at,attempts,created_at) VALUES (?,?,?, ?,?,?, 'pending',?,0,?)").bind(`checkout:${refreshed.checkout.id}:${refreshed.reminder?'recovery':'started'}:manual:${crypto.randomUUID()}`,null,kind,refreshed.checkout.email,refreshed.mail.subject,refreshed.mail.html,now,now).run();
  }
  ctx.waitUntil(runJobs(env));return json({ok:true});
 }
 }
 throw new HttpError(404,'Página não encontrada');
}
function secure(response:Response){
 const r=new Response(response.body,response);
 for(const [key,value] of Object.entries({
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
 'Strict-Transport-Security':'max-age=31536000',
 'X-Robots-Tag':'noindex, nofollow, noarchive',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
 }))r.headers.set(key,value);return r;
}
export default {
 async fetch(req:Request,env:Env,ctx:Context){try{return secure(await handle(req,env,ctx));}catch(e){if(e instanceof HttpError)return secure(json({error:e.message},e.status));console.error('Trackio request failed',e instanceof Error?e.message:'unknown');return secure(json({error:'Não foi possível concluir agora. Tente novamente em instantes.'},500));}},
 async scheduled(_event:any,env:Env,ctx:Context){ctx.waitUntil(runJobs(env));}
};
