const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
class Node {
  constructor(){this.children=[];this.dataset={};this.attrs={};this.handlers={};this.textContent='';}
  setAttribute(k,v){this.attrs[k]=v;}
  append(...kids){this.children.push(...kids);}
  replaceChildren(...kids){this.children=kids;}
  addEventListener(k,fn){this.handlers[k]=fn;}
  get lastChild(){return this.children.at(-1);}
  querySelector(sel){if(this.attrs.id===sel.slice(1))return this;for(const c of this.children){const m=c.querySelector(sel);if(m)return m;}return null;}
  click(){if(!this.disabled)this.handlers.click();}
}
const body=new Node(), posted=[], confirms=[], listeners={};
const document={createElement:()=>new Node,head:new Node,body,getElementById:id=>body.querySelector('#'+id)};
const window={parent:{postMessage:m=>posted.push(m)},confirm:m=>(confirms.push(m),true),addEventListener:(k,fn)=>listeners[k]=fn,dispatchEvent(){}};
const topic='gacha-fleet-live-v1';
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'child.js'),'utf8'),{window,document,Event});
const observe=(why,enabled)=>{
  listeners.message({source:window.parent,data:{type:topic,kind:'state',mode:'worker',hidAutoBlock:why,state:{status:'online',sale:'idle',credit:0,led:'0001',valid:true,hidAuto:enabled,events:[]}}});
};
const on=document.getElementById('fleet-auto-on'), off=document.getElementById('fleet-auto-off');
assert.equal(on.textContent,'ETV自動キー送信をON');assert.equal(off.textContent,'ETV自動キー送信をOFF');
observe('WEB100を通常画面に戻し、LEDの数字4桁を確認してください。',false);
on.click();off.click();
assert.match(document.getElementById('fleet-auto-note').textContent,/数字4桁/);
assert.equal(posted.filter(m=>m.kind==='command').length,0);
observe('',false);on.click();
observe('',true);off.click();
assert.equal(confirms.length,2);
assert.deepEqual(posted.filter(m=>m.kind==='command').map(m=>[m.operation.kind,m.operation.value]),[['hidauto',true],['hidauto',false]]);
