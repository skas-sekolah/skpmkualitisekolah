import {fail,now,password,username,text,hash,audit,type Row} from './domain.ts';
// Called only after the API has verified the caller's Auth token and live app session.
export async function directAccountPassword(db:any,schoolId:string,actor:Row,input:Row,platform=false){
 const pw=password(input.password);if(input.confirmPassword!==pw)fail('Pengesahan kata laluan tidak sepadan.');
 let targetId:string,claim=crypto.randomUUID(),uid:string|null=null,alias='',originalUid:string|null=null;
 const read=async()=>{const r=await db.from('s4_schools').select('*').eq('id',schoolId).maybeSingle();if(r.error)fail('Sekolah belum dapat dibaca.',503);if(!r.data?.enabled)fail('Sekolah aktif tidak ditemui.',404);return r.data as Row;};
 const save=async(row:Row)=>{const r=await db.from('s4_schools').update({data:row.data,revision:row.revision+1,updated_at:now()}).eq('id',schoolId).eq('revision',row.revision).eq('enabled',true).select('id');if(r.error)fail('Perubahan akaun belum dapat disimpan.',503);return !!r.data?.length;};
 const allowed=(row:Row)=>{if(!platform&&!row.data.members.some((m:Row)=>m.id===actor.id&&m.role==='admin'&&m.active===1))fail('Hanya Admin sekolah boleh menetapkan kata laluan.',403);};
 let reserved=false;
 for(let attempt=0;attempt<5;attempt++){
  const row=await read();allowed(row);const d=row.data;
  let m:Row|undefined;
  if(input.memberId)m=d.members.find((x:Row)=>x.id===input.memberId);
  else if(input.teacherId)m=d.members.find((x:Row)=>x.teacherId===input.teacherId);
  else if(input.staffId)m=d.members.find((x:Row)=>x.staffId===input.staffId);
  if(input.memberId&&!m)fail('Akaun sekolah ini tidak ditemui.',404);
  const nextUsername=input.username?username(input.username):m?.username;
  if(!nextUsername)fail('Masukkan ID pengguna.');
  if(m&&m.id===actor.id&&!platform)fail('Gunakan Tukar kata laluan untuk akaun sendiri.',403);
  if(m&&m.active!==1)fail('Aktifkan akaun dahulu.',409);
  if(m&&input.username&&nextUsername!==m.username&&!platform)fail('ID akaun sedia ada tidak boleh ditukar melalui reset kata laluan.');
  if(d.members.some((x:Row)=>x.id!==m?.id&&x.username===nextUsername))fail('ID pengguna telah digunakan.',409);
  if(!m){
   if(input.teacherId&&input.staffId)fail('Pilih seorang guru atau AKP sahaja.');
   const t=d.teachers.find((x:Row)=>x.id===input.teacherId),s=(d.staff??[]).find((x:Row)=>x.id===input.staffId),role=input.role==='admin'?'admin':'member';
   if(input.teacherId&&!t||input.staffId&&!s||!t&&!s&&role!=='admin')fail('Pilih guru atau AKP sekolah ini.',404);
   m={id:crypto.randomUUID(),schoolId,username:nextUsername,teacherId:t?.id??null,staffId:s?.id??null,displayName:t?.name||s?.name||text(input.displayName),role,active:1,authUserId:null,mustChangePassword:0,createdAt:now()};d.members.push(m);
  }
  if(m.passwordSetup?.until>now())fail('Akaun sedang diproses. Cuba semula sebentar lagi.',409);
  targetId=m.id;originalUid=m.authUserId??null;uid=originalUid;alias=await hash('standard4-invitation:'+m.id)+'@standard4.invalid';
  m.passwordSetup={claim,until:new Date(Date.now()+120000).toISOString(),username:nextUsername};
  d.sessions=d.sessions.filter((s:Row)=>s.memberId!==m!.id);d.invitations=d.invitations.filter((i:Row)=>i.memberId!==m!.id);
  audit(d,actor,'account_password_started',m.id,null,{username:nextUsername});
  if(await save(row)){reserved=true;break;}
 }
 if(!reserved)fail('Rekod sedang berubah. Cuba semula.',409);
 try{
  if(uid){const r=await db.auth.admin.updateUserById(uid,{password:pw});if(r.error)fail('Kata laluan belum dapat ditetapkan. Cuba semula.',503);}
  else{
   const r=await db.auth.admin.createUser({email:alias,password:pw,email_confirm:true});uid=r.data?.user?.id??null;
   if(!uid){
    // Recover only the stable alias for this exact member after an interrupted create.
    for(let page=1;page<=100;page++){const r=await db.auth.admin.listUsers({page,perPage:1000});if(r.error)fail('Akaun belum dapat disahkan.',503);const user=r.data.users.find((x:Row)=>x.email===alias);if(user){uid=user.id;break;}if(r.data.users.length<1000)break;}
    if(!uid)fail('Akaun belum dapat disediakan. Cuba semula.',503);
    const reset=await db.auth.admin.updateUserById(uid,{password:pw});if(reset.error)fail('Kata laluan belum dapat ditetapkan.',503);
   }
  }
  for(let attempt=0;attempt<5;attempt++){
   const row=await read();allowed(row);const m=row.data.members.find((x:Row)=>x.id===targetId!);
   if(!m||m.active!==1||m.passwordSetup?.claim!==claim||(m.authUserId??null)!==originalUid)fail('Akaun telah berubah. Muat semula dan cuba lagi.',409);
   m.username=m.passwordSetup.username;m.authUserId=uid;m.mustChangePassword=0;delete m.passwordSetup;
   row.data.sessions=row.data.sessions.filter((s:Row)=>s.memberId!==m.id);row.data.invitations=row.data.invitations.filter((i:Row)=>i.memberId!==m.id);
   audit(row.data,actor,'account_password_set',m.id,null,{username:m.username,teacherId:m.teacherId,role:m.role});
   if(await save(row))return {ok:true,username:m.username,memberId:m.id,schoolCode:row.code,hasAccount:true};
  }
  fail('Kata laluan ditetapkan tetapi rekod belum lengkap. Cuba semula selepas dua minit.',409);
 }catch(e){
  // Retain a bounded claim after uncertain Auth outcomes. No password is persisted.
  throw e;
 }
}
