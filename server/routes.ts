import type {Express} from "express";
import {requireAdmin} from "./auth";
import {registerCrud} from "./crud";
import {registerBilling} from "./billing";
import {registerFiles} from "./files";
import {registerMail} from "./mail";
import {registerBackup} from "./backup";
import {registerTestMode} from "./test-mode";
export function registerRoutes(app:Express){
 app.use("/api",requireAdmin);
 registerCrud(app);registerBilling(app);registerFiles(app);registerTestMode(app);registerBackup(app);registerMail(app);
}

