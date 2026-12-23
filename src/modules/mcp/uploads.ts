import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { POST as uploadFile } from '@/app/api/files/route';
import { POST as uploadTask } from '@/app/api/staff/tasks/attachment/route';
import { POST as uploadImage } from '@/app/api/staff/store/image/route';
import { canPick } from '@/modules/staff-entry/access';
import { entryRepo } from '@/modules/staff-entry/repo';
import { actionActor } from './actor';
import { issuer } from './config';

export async function upload(fd:FormData, kind:'task'|'image'|'document') {
  const me=actionActor.getStore();
  if (!me || me.role==='pricing') return {error:'not_allowed'};
  const field=(key:string)=>String(fd.get(key)??'');
  const name=field('name');
  const mime=field('mime');
  if(kind==='document'){
    let id=field('customerId');
    if(field('orderId')){
      const db=await getDb();
      const [o]=await db.select({customerId:schema.orders.customerId}).from(schema.orders).where(eq(schema.orders.id,field('orderId')));
      if(!o || (id && o.customerId!==id))return {error:'order_not_found'};
      id=o.customerId;
    }
    if(id){
      const customer=await entryRepo.customer(id);
      if(!customer||!canPick(me,customer.ownerId))return {error:'not_found'};
    }
  }
  const data=Buffer.from(field('base64'),'base64');
  if(!data.length || data.toString('base64')!==field('base64'))return {error:'invalid_base64'};
  fd.delete('base64');
  fd.set('file',new File([new Uint8Array(data)],name,{type:mime}));
  const route=kind==='task'?uploadTask:kind==='image'?uploadImage:uploadFile;
  const response=await route(new Request(issuer+'/api/files',{method:'POST',headers:{referer:issuer+'/ar/staff/'},body:fd}));
  return response.json();
}
