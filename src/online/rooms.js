
import { supabase } from "./supabaseClient";
import { initialState, replay, applyMove, encodeMove } from "../engine/game";

export function newPlayerId(){ 
  const existing=localStorage.getItem("ph_player_id"); 
  if(existing) return existing; 
  const id=crypto.randomUUID(); localStorage.setItem("ph_player_id", id); return id; 
}
export function randomCode(){ return String(Math.floor(1000 + Math.random()*9000)); }
export function compactRoom(settings){ return { settings, moves:[], players:{W:null,B:null}, ready:{W:false,B:false}, status:"lobby", drawOffer:null, undoRequest:null, rematchOf:null, createdAt:Date.now() }; }

export async function createRoom(settings, player){
  for(let i=0;i<10;i++){
    const code=randomCode();
    const state=compactRoom(settings); state.players.W=player;
    const {data,error}=await supabase.from("rooms").insert({code,state}).select().single();
    if(!error) return data;
  }
  throw new Error("Could not allocate room code");
}
export async function getRoom(code){ const {data,error}=await supabase.from("rooms").select("*").eq("code",code).single(); if(error) throw error; return data; }
export async function patchRoom(code, updater){
  const room=await getRoom(code);
  const next=updater(structuredClone(room.state));
  next.updatedAt=Date.now();
  const {data,error}=await supabase.from("rooms").update({state:next, updated_at:new Date().toISOString()}).eq("code",code).select().single();
  if(error) throw error; return data;
}
export async function joinRoom(code, player){
  return patchRoom(code, s=>{ if(!s.players.W) s.players.W=player; else if(!s.players.B && s.players.W.id!==player.id) s.players.B=player; return s; });
}
export async function chooseColor(code, playerId, color){
  return patchRoom(code, s=>{
    const other=color==="W"?"B":"W";
    const ownsOther=s.players[other]?.id===playerId;
    if(ownsOther){ s.players[color]=s.players[other]; s.players[other]=null; }
    else if(!s.players[color]) {
      const cur=s.players.W?.id===playerId?"W":s.players.B?.id===playerId?"B":null;
      if(cur) s.players[cur]=null;
      s.players[color]={id:playerId, name:"Player"};
    }
    return s;
  });
}
export async function setReady(code, playerId, ready){
  return patchRoom(code, s=>{ for(const c of ["W","B"]) if(s.players[c]?.id===playerId) s.ready[c]=ready; if(s.ready.W&&s.ready.B) s.status="playing"; return s; });
}
export async function submitMove(code, playerId, move){
  return patchRoom(code, s=>{
    const color = s.players.W?.id===playerId ? "W" : s.players.B?.id===playerId ? "B" : null;
    const current = replay(s.settings, s.moves);
    if(color!==current.turn) throw new Error("Not your turn");
    applyMove(current, move, {validate:true}); // authoritative client-side validation before write
    s.moves.push(encodeMove(move));
    s.undoRequest=null; s.drawOffer=null;
    return s;
  });
}
export async function requestUndo(code, playerId){ return patchRoom(code, s=>{ s.undoRequest={by:playerId, at:Date.now()}; return s; });}
export async function respondUndo(code, approve){
  return patchRoom(code, s=>{ if(approve && s.moves.length) s.moves.pop(); s.undoRequest=null; return s; });
}
export async function offerDraw(code, playerId){ return patchRoom(code, s=>{ s.drawOffer={by:playerId, at:Date.now()}; return s; });}
export async function respondDraw(code, approve){ return patchRoom(code, s=>{ if(approve) s.status="draw"; s.drawOffer=null; return s; });}
export async function resign(code, playerId){ return patchRoom(code, s=>{ const color=s.players.W?.id===playerId?"W":"B"; s.status="resigned"; s.winner=color==="W"?"B":"W"; return s; });}
export async function rematch(code){
  return patchRoom(code, s=>{ const n=compactRoom(s.settings); n.players=s.players; n.ready={W:false,B:false}; n.rematchOf=code; return n; });
}
export function subscribeRoom(code, cb){
  const channel = supabase.channel(`room-${code}`).on("postgres_changes", {event:"UPDATE", schema:"public", table:"rooms", filter:`code=eq.${code}`}, payload=>cb(payload.new)).subscribe();
  return () => supabase.removeChannel(channel);
}
