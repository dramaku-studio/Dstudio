(() => {
 let pending=null;
 async function refreshWallet(){
  if(pending)return pending;
  const message=document.getElementById('team-wallet-status');
  pending=(async()=>{
   try{
    const wallet=await api('/api/hubmodel/wallet');
    message.textContent=wallet.state==='verified'&&wallet.balance!==null?`Dompet Hubmodel: ¥${wallet.balance} CNY · Diperiksa ${wallet.checkedAt}`:'Saldo CNY belum terverifikasi · Belum ada sinkronisasi resmi. Generate terkunci.';
   }catch{message.textContent='Saldo belum dapat dikonfirmasi. Coba Muat ulang; Generate tetap terkunci.';}
  })().finally(()=>{pending=null;});return pending;
 }
 document.getElementById('team-wallet-refresh').addEventListener('click',refreshWallet);
 window.dramasakuCredits={session:async session=>{if(session.authenticated)await refreshWallet();}};
})();
