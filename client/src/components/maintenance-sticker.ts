import QRCode from "qrcode";
import {logoDataUrl} from "../../../shared/kerngas-logo";
import {nextStickerMaintenance, stickerDate, type StickerInterval} from "../../../shared/maintenance-sticker";

async function loadLogo(): Promise<HTMLImageElement> {
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error("Logo konnte nicht geladen werden."));
    image.src=logoDataUrl;
  });
}

// Render all text and the real QR as pure black and white pixels at 2x scale.
export async function createMaintenanceSticker(url:string,lastOn:string,interval:StickerInterval,explicitNext?:string|null):Promise<string>{
  const next=explicitNext&&nextStickerMaintenance(explicitNext,12)&&explicitNext>lastOn?explicitNext:nextStickerMaintenance(lastOn,interval);
  if(!next)throw new Error("Kein gültiges Wartungsdatum vorhanden.");
  const qr=QRCode.create(url,{errorCorrectionLevel:"M"});
  const canvas=document.createElement("canvas");
  const width=384,height=663,scale=2;
  canvas.width=width*scale;canvas.height=height*scale;
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Aufkleber kann nicht erstellt werden.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.scale(scale,scale);ctx.strokeStyle="#000";ctx.fillStyle="#000";
  const border=(x:number,y:number,w:number,h:number,r:number,lineWidth:number)=>{
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.lineWidth=lineWidth;ctx.stroke();
  };
  border(6,6,width-12,height-12,14,3);
  const center=(text:string,y:number,size:number,bold=false)=>{
    ctx.font=(bold?"700 ":"400 ")+size+"px Arial, sans-serif";ctx.textAlign="center";ctx.textBaseline="top";
    ctx.fillText(text,width/2,y,width-36);
  };
  const logo=await loadLogo();
  const crop=document.createElement("canvas");crop.width=logo.naturalWidth;crop.height=logo.naturalHeight;
  const logoCtx=crop.getContext("2d");if(!logoCtx)throw new Error("Logo kann nicht verarbeitet werden.");
  logoCtx.fillStyle="#fff";logoCtx.fillRect(0,0,crop.width,crop.height);logoCtx.drawImage(logo,0,0);
  const src=logoCtx.getImageData(0,0,crop.width,crop.height);
  let minX=crop.width,minY=crop.height,maxX=-1,maxY=-1;
  for(let y=0;y<crop.height;y++)for(let x=0;x<crop.width;x++){
    const i=4*(y*crop.width+x);
    if((src.data[i]+src.data[i+1]+src.data[i+2])/3<170){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
  }
  if(maxX<minX||maxY<minY)throw new Error("Logo ist leer.");
  const sw=maxX-minX+1,sh=maxY-minY+1;
  const factor=Math.min(326/sw,94/sh),lw=sw*factor,lh=sh*factor;
  ctx.drawImage(crop,minX,minY,sw,sh,(width-lw)/2,17,lw,lh);
  center("Wartung · Reparatur · Stördienst",113,18,true);
  center("0676 61 666 46  |  kerngas.at",139,19,true);
  ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(25,168);ctx.lineTo(width-25,168);ctx.stroke();
  center("WARTUNGSNACHWEIS",182,25,true);
  center("Letzte Wartung",220,19);
  center(stickerDate(lastOn),244,35,true);
  border(21,291,width-42,70,8,2);
  center("Nächste Wartung",302,19,true);
  center(stickerDate(next),326,27,true);
  center("DIGITALER GERÄTEPASS",378,20,true);
  // Integer module widths, including a full four-module white quiet zone.
  const n=qr.modules.size,moduleSize=Math.floor(225/(n+8)),side=(n+8)*moduleSize;
  const left=Math.floor((width-side)/2)+4*moduleSize,top=403+Math.floor((225-side)/2)+4*moduleSize;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.modules.get(y,x))ctx.fillRect(left+x*moduleSize,top+y*moduleSize,moduleSize,moduleSize);
  center("Servicehistorie per QR-Code",633,17,true);
  ctx.setTransform(1,0,0,1,0,0);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
    const value=(pixels.data[i]+pixels.data[i+1]+pixels.data[i+2])/3<170?0:255;
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  return canvas.toDataURL("image/png");
}
