import { z } from 'zod';
import {adapt} from './adapter';
import {body,checked,db,fail,rateLimit,admin} from './lib/server';
import {flushIntegratorNotifications} from './integrator-notifications';
import {isIntakeBot,isLikelySpam} from './lib/intake-spam';
import {verifyIntakeTurnstile} from './lib/intake-turnstile';
export async function submit(request:Request) {
 try {
  if(request.method!=='POST')return Response.json({error:'Method not allowed'},{status:405,headers:{Allow:'POST'}});
  const raw=await body(request);
  await rateLimit(request,'genx-integrator-intake',5);
  const reference=z.uuid().safeParse(raw?.id);
  if(raw && typeof raw==='object' && isIntakeBot(raw))return Response.json({ok:true,reference:reference.success?reference.data:crypto.randomUUID()},{status:201});
  const input=z.object({id:z.uuid(),name:z.string().trim().min(1).max(120),email:z.email().max(254),phone:z.string().trim().min(1).max(80),company:z.string().trim().max(160).default(''),platform:z.string().trim().max(160).default(''),timeline:z.string().trim().max(80).default(''),description:z.string().trim().min(12).max(4000)}).parse(raw);
  await verifyIntakeTurnstile(raw.turnstile_token,'project-intake');
  const reason=isLikelySpam({...input,message:input.description});
  checked(await db().from('inquiries').upsert({id:input.id,name:input.name,email:input.email,lead_category:'integrator',message:`Phone: ${input.phone}\nCompany: ${input.company}\nPlatform: ${input.platform}\nTimeline: ${input.timeline}\n\n${input.description}`,is_spam:!!reason,spam_reason:reason},{onConflict:'id',ignoreDuplicates:true}));
  if(!reason)try{await flushIntegratorNotifications()}catch{console.warn('Integrator notification queued.');}
  return Response.json({ok:true,reference:input.id},{status:201});
 }catch(error){return fail(error)}
}
export default adapt(submit);
