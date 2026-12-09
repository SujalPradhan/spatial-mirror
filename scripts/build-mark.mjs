import {build} from 'esbuild';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),site=process.env.MARK_OUT||path.join(root,'dist-mark'),out=path.join(site,'mark'),at=(...p)=>path.join(root,...p);
// The folder is self-contained: index.html is the install page, mark/ holds the scripts and models. MARK_HOST is where that folder will be served, path included.
const hostUrl=new URL(process.env.MARK_HOST||'https://sujalpradhan.github.io/spatial-mirror'),host=(hostUrl.origin+hostUrl.pathname).replace(/\/+$/,'');
await rm(site,{recursive:true,force:true});await mkdir(out,{recursive:true});
const common={bundle:true,format:'iife',target:'chrome120',platform:'browser',minify:true,legalComments:'none',logLevel:'warning',define:{__MARK__:'true'}};
await build({...common,entryPoints:{page:at('mark/page.ts')},outdir:out,banner:{js:'(function(__markHost){'},footer:{js:'})'}});
await build({...common,entryPoints:{tracker:at('extension/tracker.ts')},outdir:out});
for(const name of ['hands','visor','cloak','bg','swap'])await build({...common,entryPoints:{[`fx-${name}`]:at(`extension/fx/${name}.ts`)},outdir:out,globalName:'m',banner:{js:'(function(register){'},footer:{js:';register(m)})'}});
await cp(at('extension/tracker.html'),path.join(out,'tracker.html'));
await cp(at('public/models/hand_landmarker.task'),path.join(out,'hand_landmarker.task'));
await cp(at('extension/models'),path.join(out,'models'),{recursive:true});
await cp(at('mark/models/efficientdet_lite0.tflite'),path.join(out,'models','efficientdet_lite0.tflite'));
await mkdir(path.join(out,'wasm'));
for(const f of ['vision_wasm_internal.js','vision_wasm_internal.wasm','vision_wasm_nosimd_internal.js','vision_wasm_nosimd_internal.wasm'])await cp(at('public/vendor/mediapipe/wasm',f),path.join(out,'wasm',f));
await cp(at('public/vendor/mediapipe/LICENSE.txt'),path.join(out,'wasm','LICENSE.txt'));
const url='javascript:'+(await readFile(at('mark/loader.js'),'utf8')).trim().replaceAll('__HOST__',host);
if(/[\n%#]/.test(url)||url.length>2000)throw new Error('loader must be one line, without % or #, under 2 KB');
await writeFile(path.join(site,'bookmark.txt'),url+'\n');
const esc=t=>t.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
await writeFile(path.join(site,'index.html'),(await readFile(at('mark/install.html'),'utf8')).replaceAll('__BOOKMARK__',esc(url)).replaceAll('__HOST__',esc(host)));
await writeFile(path.join(site,'.nojekyll'),'');
console.log('built',out,'host',host,'bookmark',url.length,'bytes');
