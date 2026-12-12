import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
const bundle=await build({entryPoints:['src/main.js'],bundle:true,minify:true,format:'iife',write:false,legalComments:'inline'});
const page=await readFile('src/page.html','utf8');
const css=await readFile('src/style.css','utf8');
const js=bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const license=await readFile('node_modules/three/LICENSE','utf8');
await writeFile('index.html',page.replace('/* MAP_CSS */',()=>css).replace('/* MAP_JS */',()=>'/* '+license+' */\n'+js));
