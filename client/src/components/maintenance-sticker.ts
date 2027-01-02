import QRCode from "qrcode";
import {logoDataUrl} from "../../../shared/kerngas-logo";
import {stickerDate,stickerNextDate} from "../../../shared/maintenance-sticker";

async function loadLogo(): Promise<HTMLImageElement> {
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error("Logo konnte nicht geladen werden."));
    image.src=logoDataUrl;
  });
}

// Render all text and the real QR as pure black and white pixels at 2x scale.
export async function createMaintenanceSticker(url:string,reportedNext:string):Promise<string>{
  const next=stickerNextDate(reportedNext);
  if(!next)throw new Error("Kein gültiges Wartungsdatum vorhanden.");
  const qr=QRCode.create(url,{errorCorrectionLevel:"M"});
  const canvas=document.createElement("canvas");
  const width=384,height=660,scale=2;
  canvas.width=width*scale;canvas.height=height*scale;
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Aufkleber kann nicht erstellt werden.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.scale(scale,scale);ctx.fillStyle="#000";
  const center=(text:string,y:number,size:number,bold=false)=>{
    ctx.font=(bold?"700 ":"400 ")+size+"px Arial, sans-serif";ctx.textAlign="center";ctx.textBaseline="top";
    ctx.fillText(text,width/2,y,width-16);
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
  const factor=Math.min(358/sw,108/sh),lw=sw*factor,lh=sh*factor;
  ctx.drawImage(crop,minX,minY,sw,sh,(width-lw)/2,7,lw,lh);
  center("Wartung · Reparatur · Stördienst",116,22,true);
  center("0676 61 666 46",145,27,true);
  center("kerngas.at",179,25,true);
  center("NÄCHSTE WARTUNG",223,32,true);
  center(stickerDate(next),261,48,true);
  center("DIGITALER GERÄTEPASS",329,26,true);
  // Larger QR, with four full white modules on every side, no enclosing frame.
  const n=qr.modules.size,moduleSize=Math.floor(274/(n+8)),side=(n+8)*moduleSize;
  const left=Math.floor((width-side)/2)+4*moduleSize,top=360+Math.floor((274-side)/2)+4*moduleSize;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.modules.get(y,x))ctx.fillRect(left+x*moduleSize,top+y*moduleSize,moduleSize,moduleSize);
  center("Servicehistorie scannen",634,22,true);
  ctx.setTransform(1,0,0,1,0,0);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
    const value=(pixels.data[i]+pixels.data[i+1]+pixels.data[i+2])/3<170?0:255;
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  return canvas.toDataURL("image/png");
}
