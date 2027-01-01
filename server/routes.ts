import type {Express} from "express";
import {requireAdmin} from "./auth";
import {registerCrud} from "./crud";
import {registerBilling} from "./billing";
import {registerFiles} from "./files";
import {registerMail} from "./mail";
import {registerBackup} from "./backup";
import {registerPublicDevicePass,registerAdminDevicePass} from "./device-pass";
export function registerRoutes(app:Express){
 registerPublicDevicePass(app);
 app.use("/api",requireAdmin);
 registerAdminDevicePass(app);
 registerCrud(app);registerBilling(app);registerFiles(app);registerBackup(app);registerMail(app);
}

