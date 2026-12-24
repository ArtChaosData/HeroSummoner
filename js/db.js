/** IndexedDB storage v6. Isolated from the legacy project. Writes resolve only after commit. */
import { normalizeCharacter, makeGame, projectGame, updateGame, validateImport, avoidCollisions, exportPayload, newId } from './games.js';
const DB_NAME='HeroSummonerMVP', DB_VERSION=2;
let connection;
function openDB(){
  if(!connection) connection=new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Закройте другие вкладки HeroSummoner и повторите.'));
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains('characters'))db.createObjectStore('characters',{keyPath:'id'});
      // Preserve the version 2 database created by earlier local builds.
      if(!db.objectStoreNames.contains('metadata'))db.createObjectStore('metadata');
    };
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();connection=null;};resolve(db);};
  }).catch(e=>{connection=null;throw e;});
  return connection;
}
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
async function transact(mode,fn){
  const db=await openDB(),tx=db.transaction('characters',mode),s=tx.objectStore('characters');
  const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Транзакция отменена'));tx.onerror=()=>reject(tx.error);});
  try{const result=await fn(s);await done;return result;}catch(e){try{tx.abort();}catch{} await done.catch(()=>{});throw e;}
}
const sorted=a=>a.sort((x,y)=>Number(Boolean(y.favorite))-Number(Boolean(x.favorite))||(y.updatedAt||0)-(x.updatedAt||0));
export const DB={
  async getAll(){return transact('readonly',async s=>sorted((await req(s.getAll())).map(normalizeCharacter)));},
  async get(id){return transact('readonly',async s=>{
    const direct=await req(s.get(id));if(direct)return normalizeCharacter(direct);
    for(const raw of await req(s.getAll())){const base=normalizeCharacter(raw),game=base.games.find(g=>g.id===id);if(game)return projectGame(base,game);}
  });},
  async put(character,{biography}={}){return transact('readwrite',async s=>{
    if(character._characterId){const base=normalizeCharacter(await req(s.get(character._characterId)));if(!base)throw Error('Персонаж удалён.');updateGame(base,character);await req(s.put(base));return {...character,_revision:base.games.find(g=>g.id===character.id).revision};}
    let rec=structuredClone(character);rec.id||=newId();rec.createdAt||=Date.now();rec.updatedAt=Date.now();
    const raw=await req(s.get(rec.id));const old=raw&&normalizeCharacter(raw);
    if(old?.games.length){ // Master mechanics immutable once any game exists; identity fields can be edited.
      if(rec.status==='draft')throw Error('Нельзя превратить игрового персонажа в черновик.');
      rec={...old,...Object.fromEntries(['name','portrait','playerName','alignment','favorite','status'].filter(k=>Object.hasOwn(rec,k)).map(k=>[k,rec[k]])),updatedAt:Date.now()};
      for(const key of ['traits','ideals','bonds','flaws','backstory']){
        if(typeof biography?.[key]==='string'){rec._wizardState||={};rec._wizardState[key]=biography[key];}
      }
    } else { // A draft has no games; promote it only upon finishing.
      if(rec.status!=='draft'&&!rec.games?.length)delete rec.games;
      rec=normalizeCharacter(rec);
    }
    await req(s.put(rec));return rec;
  });},
  async delete(id){return transact('readwrite',s=>req(s.delete(id)));},
  async createGame(id,options={}){return transact('readwrite',async s=>{const base=normalizeCharacter(await req(s.get(id)));if(!base||base.status==='draft')throw Error('Сначала завершите персонажа.');const {name,type,advancement}=options;const game=makeGame(base,{name,type,advancement});base.games.push(game);base.updatedAt=Date.now();await req(s.put(base));return game;});},
  async renameGame(id,gameId,name,type){return transact('readwrite',async s=>{const base=normalizeCharacter(await req(s.get(id)));const game=base?.games.find(g=>g.id===gameId);if(!game)throw Error('Игра не найдена.');if(typeof name!=='string'||!name.trim()||name.trim().length>500)throw Error('Введите название до 500 символов.');if(type&&!['campaign','oneshot'].includes(type))throw Error('Некорректный тип игры.');game.name=name.trim();if(type)game.type=type;game.updatedAt=base.updatedAt=Date.now();await req(s.put(base));return game;});},
  async deleteGame(id,gameId){return transact('readwrite',async s=>{const base=normalizeCharacter(await req(s.get(id)));if(!base||!base.games.some(g=>g.id===gameId))throw Error('Игра не найдена.');if(base.games.length<=1)throw Error('Нельзя удалить единственную игру.');base.games=base.games.filter(g=>g.id!==gameId);base.updatedAt=Date.now();await req(s.put(base));});},
  async exportJSON(id,gameId){let all=await this.getAll();if(id){all=all.filter(c=>c.id===id);if(!all.length)throw Error('Персонаж не найден.');if(gameId){all[0].games=all[0].games.filter(g=>g.id===gameId);if(!all[0].games.length)throw Error('Игра не найдена.');}}return new Blob([JSON.stringify(exportPayload(all),null,2)],{type:'application/json'});},
  async importJSON(jsonText,options){const imported=validateImport(jsonText,options);return transact('readwrite',async s=>{const existing=(await req(s.getAll())).map(normalizeCharacter);const chars=avoidCollisions(imported,existing);for(const c of chars)await req(s.add(c));return chars.length;});},
};
