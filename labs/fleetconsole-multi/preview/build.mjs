import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
const out=resolve('preview-dist');
await mkdir(out,{recursive:true});
for(const f of ['app.js','style.css','app.webmanifest','icon.svg','sw.js'])await copyFile('public/'+f,resolve(out,f));
await copyFile('node_modules/jsqr/dist/jsQR.js',resolve(out,'jsqr.js'));
const src=await readFile('public/index.html','utf8');
let html=src.replace('<script src="/app.js" defer>','<script src="/preview-client.js" defer></script><script src="/app.js" defer>')
 .replace('筐体には一切接続しません','公開検証版 · 実機には接続しません。登録内容はこのブラウザー内だけに保存されます。実店舗名や実機コードは入力しないでください。')
 .replace('<h2>検証版ログイン</h2><form id="login"><label>起動時のローカルパスワード<input type="password" name="password" autocomplete="current-password" required></label><button class="primary">開く</button>', '<h2>ブラウザー内デモ</h2><form id="login"><button class="primary">検証版を開く</button>')
 .replace('カメラでQRを読む','同じブラウザー環境のQRを読む')
 .replace('この端末で読み取り結果を試す','同じブラウザーでQR登録を試す');
if(html===src||!html.includes('ブラウザー内デモ'))throw Error('Preview page did not update');
await writeFile(resolve(out,'index.html'),html);
await build({entryPoints:['preview/client.mjs'],bundle:true,platform:'browser',outfile:resolve(out,'preview-client.js'),alias:{'node:crypto':resolve('preview/crypto.mjs')},legalComments:'eof'});
