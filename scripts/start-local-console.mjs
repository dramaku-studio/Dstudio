/** Convenience bootstrap for DEV ONLY. Generates local credentials ONCE in ignored 0600 file. */
import {existsSync} from 'node:fs';
import {delimiter} from 'node:path';
import {mkdir,open,readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createGoogleAuth} from '../apps/control-server/google-auth.mjs';
import {createLocalConsole} from '../apps/control-server/server.mjs';
import {validateOperatorSecretsFile} from './validate-operator-secrets.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const file=resolve(root,'.local-private','local-console-operator.json');
async function secrets(){
 await mkdir(dirname(file),{recursive:true,mode:0o700});
 try{
  const token=randomBytes(32).toString('hex');const key=randomBytes(32).toString('base64');
  const f=await open(file,'wx',0o600);try{await f.writeFile(JSON.stringify({version:1,token,key}));await f.sync();}finally{await f.close();}
 }catch(e){if(e.code!=='EEXIST')throw e;}
 await validateOperatorSecretsFile(file);
 const data=JSON.parse(await readFile(file,'utf8'));if(data.version!==1||typeof data.token!=='string'||data.token.length<20)throw Error('Invalid local operator secrets');
 return data;
}
// Desktop launches may omit package-manager paths. Keep the user's PATH first.
const mediaDirs=process.platform==='darwin'?['/opt/homebrew/bin','/usr/local/bin','/Applications/CapCut.app/Contents/Resources']:[];
process.env.PATH=[process.env.PATH||'',...mediaDirs.filter(dir=>existsSync(resolve(dir,'ffprobe')))].join(delimiter);
const s=await secrets();const port=Number(process.env.PORT||4184);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('PORT must be 1024..65535');
const googleFile=resolve(root,'.local-private','google-oauth.json');
let clientId=process.env.DRAMASAKU_GOOGLE_CLIENT_ID,clientSecret=process.env.DRAMASAKU_GOOGLE_CLIENT_SECRET;
if(!clientId&&!clientSecret&&existsSync(googleFile)){
  try{const {web}=JSON.parse(await readFile(googleFile,'utf8'));clientId=web?.client_id;clientSecret=web?.client_secret;}
  catch{console.warn('Google OAuth belum dapat dibaca. Periksa .local-private/google-oauth.json.');}
}
if((existsSync(googleFile)||clientId||clientSecret)&&!(clientId&&clientSecret))console.warn('Login Google nonaktif. Konfigurasi memerlukan Web OAuth Client ID dan Client Secret.');
const googleAuth=createGoogleAuth({clientId,clientSecret});
const offline=process.env.STUDIO_OFFLINE!=='0';
const videoOnly=process.env.DRAMASAKU_LOCAL_VIDEO_ONLY==='1';
const publicOrigin=process.env.DRAMASAKU_PUBLIC_ORIGIN||null;
const app=createLocalConsole({googleAuth,port,publicOrigin,managedVideo:true,channelMediaHosts:{hubmodel:(process.env.DRAMASAKU_HUBMODEL_MEDIA_HOSTS||'').split(',').map(host=>host.trim().toLowerCase()).filter(Boolean),'888api':(process.env.DRAMASAKU_888API_MEDIA_HOSTS||'').split(',').map(host=>host.trim().toLowerCase()).filter(Boolean)},teamLogin:true,adminToken:s.token,vaultKey:s.key,vaultFile:resolve(root,'.local-private','credentials.enc.json'),liveEnabled:false,capabilityVerified:false,imageEnabled:!offline&&!videoOnly,imageMediaHosts:(process.env.DRAMASAKU_IMAGE_MEDIA_HOSTS||'').split(',').map(x=>x.trim()).filter(Boolean),aiideAutoActivate:!offline,aiideVideoEnabled:false,aiideVideoCapabilityVerified:false,aiideReadOnlyEnabled:!offline,aiideMediaHosts:(process.env.DRAMASAKU_AIIDE_MEDIA_HOSTS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean),ttsEnabled:false,ttsCapabilityVerified:false,aiideTtsCapabilityVerified:false});
await app.listen();
console.log('\nDRAMASAKU LOCAL OPERATOR CONSOLE (DEVELOPMENT ONLY)');
console.log(`Open: http://127.0.0.1:${port}`);
console.log('Masuk dengan password tim. Password awal 654321 berlaku sampai diganti di Pengaturan.');
console.log('Never share the token or API keys in chat, screenshots, or GitHub.');
if(process.platform==='win32')console.warn('Windows: review NTFS permissions on .local-private (this console only binds to localhost).');
console.log('Managed video: '+(offline?'OFFLINE':'valid key, model catalog, enabled route, and consent required'));
if(publicOrigin)console.log(`Reference delivery aktif: ${publicOrigin} (URL referensi bertanda tangan, berlaku 1 jam)`);
console.log('AIIDE: check readiness in Video Studio; no generation occurs at startup.');
console.log('Voice TTS: DISABLED — local release lock');
console.log('Publishing remains disabled. Use Ctrl+C to stop.\n');
