import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex,utf8ToBytes} from '@noble/hashes/utils.js';
export function createHash(name){
 if(name!=='sha256')throw Error('Unsupported digest');
 let text='';
 return {update(s){text+=s;return this},digest(encoding){if(encoding!=='hex')throw Error('Unsupported encoding');return bytesToHex(sha256(utf8ToBytes(text)))}};
}
export function randomBytes(n){
 const bytes=crypto.getRandomValues(new Uint8Array(n));
 return {toString(encoding){
  if(encoding==='hex')return bytesToHex(bytes);
  if(encoding==='base64url')return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  throw Error('Unsupported encoding');
 }};
}
