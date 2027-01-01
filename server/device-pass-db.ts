import {pool} from "./db";
// Idempotent, transactional, additive migration: no existing records are modified.
let initialized:Promise<void>|undefined;
export function ensureDevicePassTable(){
 if(!initialized)initialized=(async()=>{
  const c=await pool.connect();try{
   await c.query("BEGIN");await c.query("SET LOCAL lock_timeout='5s'");
   await c.query("SELECT pg_advisory_xact_lock(157931231)");
   await c.query("CREATE SCHEMA IF NOT EXISTS kg_pass_private");
   await c.query("REVOKE ALL ON SCHEMA kg_pass_private FROM PUBLIC");
   await c.query(`CREATE TABLE IF NOT EXISTS kg_pass_private.kg_device_passes (
    device_id INTEGER PRIMARY KEY REFERENCES public.kg_devices(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{32}$'),
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
    public_device JSONB NOT NULL, supplements JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`);
   await c.query("ALTER TABLE kg_pass_private.kg_device_passes ENABLE ROW LEVEL SECURITY");
   await c.query("REVOKE ALL ON TABLE kg_pass_private.kg_device_passes FROM PUBLIC");
   await c.query(`DO $$ BEGIN IF EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON SCHEMA kg_pass_private FROM anon; REVOKE ALL ON TABLE kg_pass_private.kg_device_passes FROM anon; END IF; IF EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON SCHEMA kg_pass_private FROM authenticated; REVOKE ALL ON TABLE kg_pass_private.kg_device_passes FROM authenticated; END IF; END $$`);
   await c.query("COMMIT");
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e;}finally{c.release();}
 })().catch(e=>{initialized=undefined;throw e;});
 return initialized;
}
