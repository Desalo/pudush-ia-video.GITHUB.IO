import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pg from "pg";
import {randomUUID,createHash} from "node:crypto";
import {z} from "zod";

const app=express(),port=Number(process.env.PORT||4000),prod=process.env.NODE_ENV==="production";
const {Pool}=pg,pool=process.env.DATABASE_URL?new Pool({connectionString:process.env.DATABASE_URL,ssl:prod?{rejectUnauthorized:false}:undefined}):null;
app.disable("x-powered-by");app.set("trust proxy",1);app.use(helmet());app.use(cors({origin:process.env.FRONTEND_ORIGIN?.split(",")||false,credentials:true}));app.use(express.json({limit:"1mb"}));app.use(rateLimit({windowMs:900000,limit:100,standardHeaders:"draft-7",legacyHeaders:false}));
const access=process.env.JWT_ACCESS_SECRET,refresh=process.env.JWT_REFRESH_SECRET;
const email=z.string().email().max(254),password=z.string().min(10).max(128);
const hash=t=>createHash("sha256").update(t).digest("hex");
function config(){if(!pool)throw Error("DATABASE_URL non configurée");if(!access||access.length<32||!refresh||refresh.length<32)throw Error("Les deux secrets JWT doivent faire au moins 32 caractères")}
function accessToken(u){return jwt.sign({sub:u.id,email:u.email},access,{expiresIn:"15m",issuer:"pudush-api",audience:"pudush-web"})}
function refreshToken(id){return jwt.sign({sub:id,jti:randomUUID(),type:"refresh"},refresh,{expiresIn:"30d",issuer:"pudush-api",audience:"pudush-refresh"})}
const cookie={httpOnly:true,secure:prod,sameSite:prod?"none":"lax",path:"/api/v1/auth",maxAge:30*24*60*60*1000};
function readRefreshCookie(req){const raw=req.headers.cookie||"";for(const part of raw.split(";")){const item=part.trim();if(item.startsWith("pudush_refresh="))return decodeURIComponent(item.slice("pudush_refresh=".length))}return null}
function clearRefreshCookie(res){res.clearCookie("pudush_refresh",{httpOnly:true,secure:prod,sameSite:prod?"none":"lax",path:"/api/v1/auth"})}
const allowedOrigins=(process.env.FRONTEND_ORIGIN||"").split(",").map(v=>v.trim()).filter(Boolean);
function requireTrustedOrigin(req,res,next){const origin=req.get("origin");if(!origin||!allowedOrigins.includes(origin))return res.status(403).json({error:"Origine non autorisée."});next()}
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
app.get("/health",(_req,res)=>res.status(pool?200:503).json({status:pool?"ok":"degraded",database:pool?"configured":"missing",service:"Pudush IA Video API"}));
app.post("/api/v1/auth/register",wrap(async(req,res)=>{config();const p=z.object({email,password}).safeParse(req.body);if(!p.success)return res.status(400).json({error:"E-mail ou mot de passe invalide (10 caractères minimum)."});const e=p.data.email.toLowerCase(),pw=await bcrypt.hash(p.data.password,12);try{const q=await pool.query("INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id,email",[e,pw]);const u=q.rows[0],rt=refreshToken(u.id);await pool.query("INSERT INTO refresh_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '30 days')",[u.id,hash(rt)]);res.cookie("pudush_refresh",rt,cookie).status(201).json({user:u,accessToken:accessToken(u)})}catch(err){if(err.code==="23505")return res.status(409).json({error:"Adresse e-mail déjà utilisée."});throw err}}));
app.post("/api/v1/auth/login",wrap(async(req,res)=>{config();const p=z.object({email,password:z.string().min(1).max(128)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:"Identifiants invalides."});const q=await pool.query("SELECT id,email,password_hash FROM users WHERE email=$1",[p.data.email.toLowerCase()]),u=q.rows[0];if(!u||!await bcrypt.compare(p.data.password,u.password_hash))return res.status(401).json({error:"E-mail ou mot de passe incorrect."});const rt=refreshToken(u.id);await pool.query("INSERT INTO refresh_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '30 days')",[u.id,hash(rt)]);res.cookie("pudush_refresh",rt,cookie).json({user:{id:u.id,email:u.email},accessToken:accessToken(u)})}));
app.post("/api/v1/auth/refresh",requireTrustedOrigin,wrap(async(req,res)=>{config();const old=readRefreshCookie(req);if(!old)return res.status(401).json({error:"Jeton de renouvellement manquant."});let claims;try{claims=jwt.verify(old,refresh,{issuer:"pudush-api",audience:"pudush-refresh"})}catch{return res.status(401).json({error:"Session expirée."})}const client=await pool.connect();try{await client.query("BEGIN");const s=await client.query("SELECT id,user_id FROM refresh_sessions WHERE token_hash=$1 AND expires_at>NOW() FOR UPDATE",[hash(old)]);if(!s.rowCount||s.rows[0].user_id!==claims.sub){await client.query("ROLLBACK");return res.status(401).json({error:"Session révoquée."})}await client.query("DELETE FROM refresh_sessions WHERE id=$1",[s.rows[0].id]);const q=await client.query("SELECT id,email FROM users WHERE id=$1",[claims.sub]),u=q.rows[0],next=refreshToken(u.id);await client.query("INSERT INTO refresh_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '30 days')",[u.id,hash(next)]);await client.query("COMMIT");res.cookie("pudush_refresh",next,cookie).json({user:u,accessToken:accessToken(u)})}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}}));
app.post("/api/v1/auth/logout",requireTrustedOrigin,wrap(async(req,res)=>{config();const token=readRefreshCookie(req);if(token)await pool.query("DELETE FROM refresh_sessions WHERE token_hash=$1",[hash(token)]);clearRefreshCookie(res);res.status(204).end()}));
const auth=wrap(async(req,res,next)=>{config();const token=(req.headers.authorization||"").replace(/^Bearer /,"");if(!token)return res.status(401).json({error:"Authentification requise."});try{const c=jwt.verify(token,access,{issuer:"pudush-api",audience:"pudush-web"}),q=await pool.query("SELECT id,email FROM users WHERE id=$1",[c.sub]);if(!q.rowCount)return res.status(401).json({error:"Session invalide."});req.user=q.rows[0];next()}catch{return res.status(401).json({error:"Jeton invalide ou expiré."})}});
app.get("/api/v1/me",auth,(req,res)=>res.json({user:req.user}));
app.post("/api/v1/generations",auth,wrap(async(req,res)=>{
 const p=z.object({prompt:z.string().trim().min(8).max(1800),aspectRatio:z.enum(["16:9","9:16","1:1"]),duration:z.number().int().min(1).max(30),quality:z.enum(["standard","élevée","high"]),model:z.string().max(60).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Paramètres invalides."});
 if(!process.env.VIDEO_ENGINE_URL)return res.status(503).json({error:"Le moteur Wan 2.2 n'est pas encore connecté. Votre demande n'a pas été facturée ni enregistrée."});
 const id=randomUUID();
 const payload={id,prompt:p.data.prompt,aspect_ratio:p.data.aspectRatio,duration_seconds:p.data.duration,quality:p.data.quality,model:p.data.model||"wan2.2"};
 await pool.query("INSERT INTO generations(id,user_id,prompt,aspect_ratio,duration_seconds,quality,model,status) VALUES($1,$2,$3,$4,$5,$6,$7,'queued')",[id,req.user.id,payload.prompt,payload.aspect_ratio,payload.duration_seconds,payload.quality,payload.model]);
 try{
  const r=await fetch(new URL("/v1/generations",process.env.VIDEO_ENGINE_URL),{method:"POST",headers:{"Content-Type":"application/json",...(process.env.VIDEO_ENGINE_TOKEN?{Authorization:"Bearer "+process.env.VIDEO_ENGINE_TOKEN}:{})},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error("Moteur vidéo indisponible.");
  const status=["queued","processing","completed","failed"].includes(data.status)?data.status:"queued";
  await pool.query("UPDATE generations SET status=$1,engine_job_id=$2,output_url=$3,updated_at=NOW() WHERE id=$4",[status,data.job_id||data.id||null,data.output_url||null,id]);
  return res.status(202).json({id,status});
 }catch(err){
  await pool.query("UPDATE generations SET status='failed',error_message='Moteur vidéo inaccessible',updated_at=NOW() WHERE id=$1",[id]);
  return res.status(502).json({error:"Le moteur Wan 2.2 ne répond pas. Réessayez plus tard."});
 }
}));
app.get("/api/v1/generations",auth,wrap(async(req,res)=>{
 const q=await pool.query("SELECT id,prompt,aspect_ratio,duration_seconds,quality,model,status,output_url,created_at,updated_at FROM generations WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",[req.user.id]);
 res.json({items:q.rows});
}));
app.get("/api/v1/generations/:id",auth,wrap(async(req,res)=>{
 const q=await pool.query("SELECT id,prompt,aspect_ratio,duration_seconds,quality,model,status,output_url,created_at,updated_at FROM generations WHERE id=$1 AND user_id=$2",[req.params.id,req.user.id]);
 if(!q.rowCount)return res.status(404).json({error:"Projet introuvable."});
 res.json({item:q.rows[0]});
}));
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:err.message.includes("configur")||err.message.includes("secrets")?err.message:"Erreur interne du serveur."})});
async function start(){
 if(pool){
 await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
 await pool.query(`CREATE TABLE IF NOT EXISTS users(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),email VARCHAR(254) NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await pool.query(`CREATE TABLE IF NOT EXISTS refresh_sessions(id BIGSERIAL PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash CHAR(64) NOT NULL UNIQUE,expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await pool.query(`CREATE TABLE IF NOT EXISTS generations(
 id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 prompt TEXT NOT NULL,aspect_ratio VARCHAR(8) NOT NULL,duration_seconds INTEGER NOT NULL,
 quality VARCHAR(20) NOT NULL,model VARCHAR(60) NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'queued',
 engine_job_id TEXT,output_url TEXT,error_message TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 }
 app.listen(port,()=>console.log("Pudush API running on "+port));
}
start().catch(err=>{console.error("Startup failed:",err);process.exit(1)});