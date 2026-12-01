import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateKeyPair, SignJWT } from 'jose';
import { createGoogleAuth } from '../../google-auth.mjs';

export async function googleFixture() {
  const clientId='aragi-test.apps.googleusercontent.com';
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const responses=new Map();
  const auth=createGoogleAuth({clientId,clientSecret:'local-fixture',keys:publicKey,fetchImpl:async(url,opts)=>{
    assert.equal(url,'https://oauth2.googleapis.com/token');
    const form=opts.body, code=form.get('code'), entry=responses.get(code);
    if(!entry)return Response.json({error:'invalid_grant'},{status:400});
    responses.delete(code);
    assert.equal(form.get('client_id'),clientId);
    assert.equal(form.get('redirect_uri'),entry.start.get('redirect_uri'));
    assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'),entry.start.get('code_challenge'));
    const token=await new SignJWT(entry.claims).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('2m').sign(privateKey);
    return Response.json({id_token:token});
  }});
  function authorize(location,subject, overrides={}){
    const start=new URL(location).searchParams, code=crypto.randomUUID();
    responses.set(code,{start,claims:{iss:'https://accounts.google.com',aud:clientId,sub:subject,email:subject+'@example.test',email_verified:true,nonce:start.get('nonce'),...overrides}});
    const callback=new URL(start.get('redirect_uri'));
    callback.search=new URLSearchParams({state:start.get('state'),code}).toString();
    return callback;
  }
  async function begin(origin,intent,legacyCode){
    const res=await fetch(origin+'/api/auth/google/start',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({intent,legacyCode})});
    assert.equal(res.status,200);
    return {location:(await res.json()).location,cookie:res.headers.get('set-cookie').split(';')[0]};
  }
  async function login(origin,subject,intent='signup',overrides={},legacyCode){
    const flow=await begin(origin,intent,legacyCode), callback=authorize(flow.location,subject,overrides);
    const res=await fetch(callback,{headers:{cookie:flow.cookie},redirect:'manual'});
    assert.equal(res.status,303);
    const sessionCookie=res.headers.getSetCookie().find(c=>c.startsWith('ds_session='))?.split(';')[0];
    if(!sessionCookie)return {location:res.headers.get('location')};
    const session=await (await fetch(origin+'/api/session',{headers:{cookie:sessionCookie}})).json();
    return {cookie:sessionCookie,session,location:res.headers.get('location')};
  }
  return {auth,authorize,begin,login};
}
