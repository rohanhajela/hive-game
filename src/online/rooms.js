import { supabase } from "./supabaseClient";
import { replay, applyMove, encodeMove } from "../engine/game";

export function newPlayerId(){
  const existing=localStorage.getItem("ph_player_id");
  if(existing) return existing;
  const id=crypto.randomUUID(); localStorage.setItem("ph_player_id", id); return id;
}
export function randomCode(){ return String(Math.floor(1000 + Math.random()*9000)); }

async function updateRoom(code, patch){
  const {data,error}=await supabase.from("rooms").update(patch).eq("code",code).select().single();
  if(error) throw error;
  return data;
}

export async function createRoom(settings, player){
  for(let i=0;i<10;i++){
    const code=randomCode();
    const players={W:{...player, ready:false}, B:null};
    const {data,error}=await supabase.from("rooms").insert({
      code, settings, players, moves:[], status:"lobby", turn:"W"
    }).select().single();
    if(!error) return data;
  }
  throw new Error("Could not allocate room code");
}

export async function getRoom(code){
  const {data,error}=await supabase.from("rooms").select("*").eq("code",code).single();
  if(error) throw error;
  return data;
}

export async function joinRoom(code, player){
  const room=await getRoom(code);
  const players=structuredClone(room.players||{W:null,B:null});
  if(players.W?.id===player.id || players.B?.id===player.id) return room;
  if(!players.W) players.W={...player, ready:false};
  else if(!players.B) players.B={...player, ready:false};
  else return room;
  return updateRoom(code, {players});
}

export async function chooseColor(code, playerId, color){
  const room=await getRoom(code);
  const players=structuredClone(room.players||{W:null,B:null});
  const other=color==="W"?"B":"W";
  if(players[other]?.id===playerId){
    players[color]=players[other]; players[other]=null;
  } else if(!players[color]){
    const cur=players.W?.id===playerId?"W":players.B?.id===playerId?"B":null;
    const existing = cur ? players[cur] : {id:playerId, name:"Player", ready:false};
    if(cur) players[cur]=null;
    players[color]=existing;
  }
  return updateRoom(code, {players});
}

export async function setReady(code, playerId, ready){
  const room=await getRoom(code);
  const players=structuredClone(room.players||{W:null,B:null});
  for(const c of ["W","B"]){
    if(players[c]?.id===playerId) players[c]={...players[c], ready};
  }
  const patch={players};
  if(players.W?.ready && players.B?.ready && room.status==="lobby") patch.status="playing";
  return updateRoom(code, patch);
}

export async function submitMove(code, playerId, move){
  const room=await getRoom(code);
  const color=room.players?.W?.id===playerId ? "W" : room.players?.B?.id===playerId ? "B" : null;
  const current=replay(room.settings, room.moves);
  if(color!==current.turn) throw new Error("Not your turn");
  const next=applyMove(current, move, {validate:true});
  const patch={
    moves:[...room.moves, encodeMove(move)],
    turn:next.turn,
    undo_request:null,
    draw_offer:null
  };
  if(next.winner){ patch.status="finished"; patch.winner=next.winner; }
  else if(next.draw){ patch.status="draw"; }
  return updateRoom(code, patch);
}

export async function requestUndo(code, playerId){
  return updateRoom(code, {undo_request:{by:playerId, at:Date.now()}});
}

export async function respondUndo(code, approve){
  const room=await getRoom(code);
  if(approve && room.moves.length){
    const newMoves=room.moves.slice(0,-1);
    const next=replay(room.settings, newMoves);
    return updateRoom(code, {
      moves:newMoves,
      turn:next.turn,
      status:"playing",
      winner:null,
      undo_request:null
    });
  }
  return updateRoom(code, {undo_request:null});
}

export async function offerDraw(code, playerId){
  return updateRoom(code, {draw_offer:{by:playerId, at:Date.now()}});
}

export async function respondDraw(code, approve){
  const patch={draw_offer:null};
  if(approve) patch.status="draw";
  return updateRoom(code, patch);
}

export async function resign(code, playerId){
  const room=await getRoom(code);
  const color=room.players?.W?.id===playerId ? "W" : "B";
  return updateRoom(code, {status:"resigned", winner:color==="W"?"B":"W"});
}

export async function rematch(code){
  const room=await getRoom(code);
  const players=structuredClone(room.players||{W:null,B:null});
  if(players.W) players.W.ready=false;
  if(players.B) players.B.ready=false;
  return updateRoom(code, {
    settings:room.settings,
    players,
    moves:[],
    status:"lobby",
    turn:"W",
    winner:null,
    undo_request:null,
    draw_offer:null,
    rematch_request:{of:code, at:Date.now()}
  });
}

export function subscribeRoom(code, cb){
  const channel=supabase.channel(`room-${code}`).on(
    "postgres_changes",
    {event:"UPDATE", schema:"public", table:"rooms", filter:`code=eq.${code}`},
    payload=>cb(payload.new)
  ).subscribe();
  return () => supabase.removeChannel(channel);
}
