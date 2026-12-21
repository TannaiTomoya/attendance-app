import { build } from "vite";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const common = {configFile:false,publicDir:false,root:resolve("vercel")};
const outDir = resolve("out");
await build({...common,build:{outDir,emptyOutDir:true}});
await build({...common,build:{
  ssr:resolve("app/AttendanceExperience.tsx"),
  outDir:resolve(".vinext/static-entrance"), emptyOutDir:true,
  rollupOptions:{output:{entryFileNames:"entrance.mjs"}}
}});
const {default: App} = await import(pathToFileURL(resolve(".vinext/static-entrance/entrance.mjs")));
const html=await readFile("out/index.html","utf8");
if (!html.includes("<!--entrance-->")) throw Error("No entrance placeholder");
await writeFile("out/index.html",html.replace("<!--entrance-->",()=>renderToString(createElement(App))));
for(const file of ["mark.svg","workshop-small.webp","workshop.webp"]) await copyFile("public/"+file,"out/"+file);
await copyFile("vercel/vercel.json","out/vercel.json");
