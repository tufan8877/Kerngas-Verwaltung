import type {Express,Request,Response,NextFunction} from "express";
import session from "express-session";
import pgSession from "connect-pg-simple";
import {createHash,timingSafeEqual} from "node:crypto";
import {pool} from "./db";
declare module "express-session" {interface SessionData {adminEmail?:string}}
const failed=new Map<string,{n:number,until:number}>();
function sameSecret(a:string,b:string){const aa=createHash("sha256").update(a).digest();const bb=createHash("sha256").update(b).digest();return timingSafeEqual(aa,bb);}
export function setupAuth(app:Express){
 const secret=process.env.SESSION_SECRET;
 if(!secret || secret.length<32) throw new Error("SESSION_SECRET muss mindestens 32 Zeichen haben");
 const Store=pgSession(session);
 app.set("trust proxy",1);
 const secure=process.env.NODE_ENV==="production"||process.env.RENDER==="true";
 app.use(session({
  store:new Store({pool,createTableIfMissing:true,tableName:"kg_user_sessions"}),
  secret,saveUninitialized:false,resave:false,
  cookie:{httpOnly:true,secure,sameSite:"lax",maxAge:1000*60*60*4}
 }));
 app.use((req,res,next)=>{
  if(["POST","PUT","PATCH","DELETE"].includes(req.method)){
   const origin=req.get("origin");if(req.get("sec-fetch-site")==="cross-site")return res.status(403).json({message:"Ungültiger Ursprung"});if(origin){
    try{if(new URL(origin).host!==req.get("host"))return res.status(403).json({message:"Ungültiger Ursprung"});}
    catch{return res.status(403).json({message:"Ungültiger Ursprung"});}
   }
  }next();
 });
 app.post("/api/auth/login",(req,res)=>{
  const ip=req.ip||"unknown",now=Date.now();failed.forEach((value,key)=>{if(value.until<=now)failed.delete(key);});if(failed.size>=10000&&!failed.has(ip))return res.status(429).json({message:"Bitte später erneut versuchen."});const state=failed.get(ip);
  if(state && state.n>=8 && now<state.until)return res.status(429).json({message:"Zu viele Versuche. Bitte später erneut versuchen."});
  const email=String(req.body?.email||"").trim().toLowerCase();
  const password=String(req.body?.password||"");
  const expectedEmail=(process.env.ADMIN_EMAIL||"").trim().toLowerCase();
  const expectedPassword=process.env.ADMIN_PASSWORD||"";
  if(!expectedEmail||!expectedPassword||!sameSecret(email,expectedEmail)||!sameSecret(password,expectedPassword)){
   failed.set(ip,{n:(state?.until||0)>now?(state?.n||0)+1:1,until:now+15*60*1000});
   return res.status(401).json({message:"Zugangsdaten ungültig"});
  }
  failed.delete(ip);req.session.regenerate(err=>{
   if(err)return res.status(500).json({message:"Login fehlgeschlagen"});
   req.session.adminEmail=expectedEmail;req.session.save(error=>{if(error)return res.status(500).json({message:"Login fehlgeschlagen"});res.json({email:expectedEmail});});
  });
 });
 app.post("/api/auth/logout",(req,res)=>{req.session.destroy(()=>{res.clearCookie("connect.sid",{httpOnly:true,secure,sameSite:"lax"});res.json({ok:true});});});
 app.get("/api/auth/user",(req,res)=>req.session.adminEmail?res.json({email:req.session.adminEmail}):res.status(401).json({message:"Nicht angemeldet"}));
}
export function requireAdmin(req:Request,res:Response,next:NextFunction){if(!req.session.adminEmail)return res.status(401).json({message:"Nicht angemeldet"});next();}
