export async function api<T=any>(path:string,data?:unknown):Promise<T>{
 const r=await fetch(path,{credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},method:data?'POST':'GET',body:data?JSON.stringify(data):undefined});
 const result=await r.json().catch(()=>({error:'Serviço temporariamente indisponível'}));
 if(!r.ok){const error=new Error(result.error||'Não foi possível concluir') as Error&{status:number};error.status=r.status;throw error;}return result;
}
export const labels:Record<string,string>={preparing:'Em preparação',in_transit:'Em trânsito',out_for_delivery:'Saiu para entrega',delivered:'Entregue',cancelled:'Cancelado',attention:'Em verificação',pending:'Agendado',sending:'Enviando',sent:'Enviado',failed:'Falha'};
export const date=(n:number)=>new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}).format(n);
export const shortDate=(n:number)=>new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'long',timeZone:'America/Sao_Paulo'}).format(n);
