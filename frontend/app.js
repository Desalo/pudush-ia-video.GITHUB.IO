// Set the public backend URL here. Never put provider API keys in frontend code.
window.PUDUSH_API_URL = window.PUDUSH_API_URL || "https://pudush-ia-video-github-io.onrender.com";
const $ = id => document.getElementById(id);
let accessToken = null;

let toastTimer;
function apiBase(){const value=window.PUDUSH_API_URL;return value.endsWith("/")?value.slice(0,-1):value}
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),3000)}
$("year").textContent=new Date().getFullYear();
$("prompt").addEventListener("input",e=>$("count").textContent=e.target.value.length+" / 1800");
$("ratio").addEventListener("change",e=>{$("screen").style.aspectRatio=e.target.value.replace(":"," / ");$("format").textContent=e.target.value+" · "+(e.target.value==="9:16"?"Portrait":e.target.value==="1:1"?"Carré":"Paysage")});
$("new").addEventListener("click",()=>$("prompt").focus());
$("menu").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
document.querySelectorAll(".nav").forEach(a=>a.addEventListener("click",()=>$("sidebar").classList.remove("open")));

async function authRequest(mode){
 const base=apiBase();if(!base)return toast("Backend non configuré.");
 const email=$("auth-email").value.trim(),password=$("auth-password").value;
 if(!email||!password)return toast("Saisis ton e-mail et ton mot de passe.");
 try{
  const response=await fetch(base+"/api/v1/auth/"+mode,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"include",body:JSON.stringify({email,password})});
  const data=await response.json();if(!response.ok)throw Error(data.error||"Authentification refusée.");
  accessToken=data.accessToken;
  $("auth-state").textContent="Connecté : "+data.user.email;$("logout").hidden=false;
  toast(mode==="register"?"Compte créé.":"Connexion réussie.");loadProjects();
 }catch(error){toast(error.message)}
}
$("auth-form").addEventListener("submit",event=>{event.preventDefault();authRequest("login")});
$("register").addEventListener("click",()=>authRequest("register"));
$("logout").addEventListener("click",async()=>{
 const base=apiBase();try{if(base)await fetch(base+"/api/v1/auth/logout",{method:"POST",credentials:"include"})}
 finally{accessToken=null;$("auth-state").textContent="Déconnecté.";$("logout").hidden=true;toast("Déconnexion effectuée.")}
});
async function loadProjects(){
 if(!accessToken)return;
 try{
  const response=await fetch(apiBase()+"/api/v1/generations",{headers:{Authorization:"Bearer "+accessToken}});
  if(!response.ok)return;
  const data=await response.json();
  $("project-list").replaceChildren();
  for(const item of (data.items||[])){
   const row=document.createElement("div");
   row.textContent=(item.prompt||"Projet vidéo").slice(0,100)+" — "+item.status+" — "+new Date(item.created_at).toLocaleDateString("fr-FR");
   $("project-list").append(row);
  }
  $("empty").hidden=(data.items||[]).length>0;
 }catch{}
}
async function renewAccessToken(){const base=apiBase();if(!base)return false;const response=await fetch(base+"/api/v1/auth/refresh",{method:"POST",credentials:"include"});if(!response.ok){accessToken=null;return false}const data=await response.json();accessToken=data.accessToken;return true}
async function checkServer(){
 const base=apiBase();if(!base){$("server-state").textContent="Backend non configuré : définis PUDUSH_API_URL dans app.js.";return}
 $("server-state").textContent="Vérification…";
 try{const response=await fetch(base+"/health");if(!response.ok)throw Error("HTTP "+response.status);const data=await response.json();$("server-state").textContent="Serveur accessible · "+data.service+" · "+data.status;toast("Serveur accessible")}
 catch(error){$("server-state").textContent="Serveur inaccessible : "+error.message;toast("Connexion impossible")}
}
$("check").addEventListener("click",checkServer);
$("form").addEventListener("submit",async event=>{
 event.preventDefault();const prompt=$("prompt").value.trim();
 if(prompt.length<8)return toast("Décris ton idée avec au moins 8 caractères.");
 const base=apiBase();if(!base)return toast("Backend non connecté : aucune génération lancée.");
 if(!accessToken)return toast("Connecte-toi avant de demander une génération.");
 const button=$("generate");button.disabled=true;button.textContent="Envoi en cours…";
 try{
  let response=await fetch(base+"/api/v1/generations",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+accessToken},body:JSON.stringify({prompt,aspectRatio:$("ratio").value,duration:Number($("duration").value),quality:$("quality").value.toLowerCase(),model:$("model").value})});
  if(response.status===401&&await renewAccessToken()){response=await fetch(base+"/api/v1/generations",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+accessToken},body:JSON.stringify({prompt,aspectRatio:$("ratio").value,duration:Number($("duration").value),quality:$("quality").value.toLowerCase(),model:$("model").value})})}
  const data=await response.json();if(!response.ok)throw Error(data.error||"Erreur serveur.");
  $("empty").hidden=true;const row=document.createElement("div");row.textContent=prompt.slice(0,100)+" — demande "+data.id;$("project-list").prepend(row);toast("Demande transmise au serveur.");
 }catch(error){toast(error.message)}
 finally{button.disabled=false;button.textContent="✦　Préparer la génération　→"}
});
checkServer();renewAccessToken().then(ok=>{if(ok){$("auth-state").textContent="Session restaurée."; $("logout").hidden=false;loadProjects()}});
