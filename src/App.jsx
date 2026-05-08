
import React,{useEffect,useMemo,useRef,useState} from "react";
import { createRoot } from "react-dom/client";
import { motion } from "framer-motion";
import "./style.css";
import { ALL_PIECES, initialState, replay, legalPlacements, legalMovesFrom, applyMove, p, k, top, encodeMove } from "./engine/game";
import { hasSupabase } from "./online/supabaseClient";
import { createRoom, joinRoom, getRoom, subscribeRoom, setReady, submitMove, requestUndo, respondUndo, offerDraw, respondDraw, resign, rematch, newPlayerId } from "./online/rooms";

const SIZE=42, SQ=Math.sqrt(3);
function xy(q,r){return {x:SIZE*SQ*(q+r/2),y:SIZE*1.5*r}}
function poly(s=SIZE-2){return Array.from({length:6},(_,i)=>{const a=Math.PI/180*(60*i-30);return `${s*Math.cos(a)},${s*Math.sin(a)}`}).join(" ")}
function playerObj(){ return { id:newPlayerId(), name:localStorage.getItem("ph_name")||"Player" } }
function playSound(on){ if(!on) return; try{ const ctx=new AudioContext(); const o=ctx.createOscillator(); const g=ctx.createGain(); o.frequency.value=440; g.gain.value=.035; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime+.05); }catch{} }
function buzz(on){ if(on && navigator.vibrate) navigator.vibrate(20); }

function Lobby({room,setRoom,setView,settings,setSettings,player,setPlayer}) {
  const [code,setCode]=useState("");
  const [name,setName]=useState(player.name);
  function saveName(v){setName(v); localStorage.setItem("ph_name",v); setPlayer({...player,name:v})}
  async function create(){ const r=await createRoom(settings,{...player,name}); localStorage.setItem("ph_last_room",r.code); setRoom(r); history.replaceState(null,"",`?room=${r.code}`); }
  async function join(){ const r=await joinRoom(code,{...player,name}); localStorage.setItem("ph_last_room",r.code); setRoom(r); history.replaceState(null,"",`?room=${code}`); }
  if(!hasSupabase) return <div className="panel"><h1>Pocket Hive V3</h1><p className="muted">Add Supabase env vars first. You can still read the code and run tests.</p></div>
  return <div className="app"><div className="panel stack">
    <h1>Pocket Hive V3</h1><p className="muted">Create a room, share a 4-digit code or invite link, and play live.</p>
    <input className="input" value={name} onChange={e=>saveName(e.target.value)} placeholder="Your name"/>
    <div className="panel stack">
      <b>Expansions</b>
      {["mosquito","ladybug","pillbug"].map(x=><label key={x} className="row"><input type="checkbox" checked={!!settings.expansions[x]} onChange={e=>setSettings({...settings,expansions:{...settings.expansions,[x]:e.target.checked}})}/>{x}</label>)}
    </div>
    <button className="btn" onClick={create}>Create room</button>
    <div className="row"><input className="input" style={{flex:1}} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="4-digit code"/><button className="btn secondary" onClick={join}>Join</button></div>
    <button className="btn secondary" onClick={async()=>{const c=localStorage.getItem("ph_last_room"); if(c){const r=await getRoom(c); setRoom(r);}}}>Resume last room</button>
  </div><div className="panel"><h1>What’s in V3</h1><p className="muted">Lobby, ready states, color assignment, invite links, reconnect, undo/draw/resign, replay scrubber, zoom/pan, last move highlight, sounds, haptics, compact move log, cleanup SQL, and rule tests.</p></div></div>
}

function RoomLobby({room,setRoom,player}) {
  const s=room.state, url=`${location.origin}${location.pathname}?room=${room.code}`;
  const myColor=s.players.W?.id===player.id?"W":s.players.B?.id===player.id?"B":null;
  async function refresh(){ setRoom(await getRoom(room.code)); }
  useEffect(()=>subscribeRoom(room.code,setRoom),[room.code]);
  return <div className="app"><div className="panel stack">
    <h1>Room {room.code}</h1>
    <button className="btn" onClick={()=>navigator.clipboard.writeText(url)}>Copy invite link</button>
    <div className="row"><span className="badge">White: {s.players.W?.name||"empty"}</span><span className="badge">Black: {s.players.B?.name||"empty"}</span></div>
    <p className="muted">Choose color by joining the empty side. Ready starts the game once both players are ready.</p>
    <div className="row">
      <button className="btn secondary" disabled={!!s.players.W && s.players.W.id!==player.id}>White</button>
      <button className="btn secondary" disabled={!!s.players.B && s.players.B.id!==player.id}>Black</button>
    </div>
    <button className="btn" disabled={!myColor} onClick={async()=>setRoom(await setReady(room.code,player.id,!s.ready[myColor]))}>{s.ready[myColor]?"Unready":"Ready"}</button>
    <button className="btn secondary" onClick={refresh}>Refresh</button>
  </div><div className="panel stack"><h1>Players</h1><div>White ready: {String(s.ready.W)}</div><div>Black ready: {String(s.ready.B)}</div></div></div>
}

function Game({room,setRoom,player}) {
  const [selectedHand,setSelectedHand]=useState("Q"), [selectedBoard,setSelectedBoard]=useState(null), [message,setMessage]=useState("");
  const [scrub,setScrub]=useState(null), [sound,setSound]=useState(true), [haptic,setHaptic]=useState(true);
  const [pan,setPan]=useState({x:0,y:0,z:1}); const drag=useRef(null);
  const state=useMemo(()=>replay(room.state.settings, room.state.moves, scrub==null?room.state.moves.length:scrub),[room.state,scrub]);
  const myColor=room.state.players.W?.id===player.id?"W":room.state.players.B?.id===player.id?"B":null;
  const isMyTurn=myColor===state.turn && room.state.status==="playing" && scrub==null && !state.winner && !state.draw;
  const placements=useMemo(()=>legalPlacements(state,state.turn),[state]);
  const moves=useMemo(()=>selectedBoard?legalMovesFrom(state,selectedBoard):[],[state,selectedBoard]);
  const highs=new Set(selectedBoard?moves:placements);
  const lastMove=room.state.moves.at(-1); const lastTo=lastMove?.startsWith("p:")?lastMove.split(":")[2]:lastMove?.split(">")[1];
  useEffect(()=>subscribeRoom(room.code,(r)=>{setRoom(r); setScrub(null)}),[room.code]);
  useEffect(()=>{ if(state.winner||state.draw||room.state.status==="draw"||room.state.status==="resigned") playSound(sound); },[state.winner,state.draw,room.state.status]);
  const pieces=Object.fromEntries(Object.entries(ALL_PIECES).filter(([id,def])=>!def.expansion || room.state.settings.expansions[def.expansion]));
  async function cellClick(key0){
    if(!isMyTurn){ setMessage(scrub!=null?"Exit replay to move.":"Waiting for opponent."); return; }
    try{
      let move=null;
      if(selectedBoard){ if(!moves.includes(key0)) return; move={t:"m",from:selectedBoard,to:key0}; }
      else if(state.board[key0]?.length){ const pc=top(state.board[key0]); if(pc?.[0]===myColor){setSelectedBoard(key0); setMessage("Showing legal moves."); buzz(haptic);} return; }
      else { move={t:"p",c:selectedHand,to:key0}; }
      applyMove(state,move,{validate:true});
      await submitMove(room.code,player.id,move); setSelectedBoard(null); playSound(sound); buzz(haptic);
    } catch(e){ setMessage(e.message); }
  }
  const cells=[...new Set([...Object.keys(state.board),...placements,...moves,lastTo].filter(Boolean))];
  if(cells.length===0) cells.push("0,0");
  const pts=cells.map(p).map(({q,r})=>xy(q,r)); const minX=Math.min(...pts.map(x=>x.x))-120, maxX=Math.max(...pts.map(x=>x.x))+120, minY=Math.min(...pts.map(x=>x.y))-120, maxY=Math.max(...pts.map(x=>x.y))+120;
  async function doRematch(){ setRoom(await rematch(room.code)); }
  const finished = state.winner || state.draw || room.state.status==="draw" || room.state.status==="resigned";
  return <div className="app">
    <div className="panel stack">
      <h1>Room {room.code}</h1>
      <div className="row"><span className="badge">You: {myColor||"spectator"}</span><span className="badge">Turn: {state.turn==="W"?"White":"Black"}</span></div>
      <div className="muted">{message || (isMyTurn?"Your turn.":"Waiting for opponent.")}</div>
      <div className="row">
        <button className="btn secondary" onClick={()=>navigator.clipboard.writeText(`${location.origin}${location.pathname}?room=${room.code}`)}>Copy invite</button>
        <button className="btn secondary" onClick={()=>setSound(!sound)}>Sound {sound?"on":"off"}</button>
        <button className="btn secondary" onClick={()=>setHaptic(!haptic)}>Haptics {haptic?"on":"off"}</button>
      </div>
      <div className="tray">{Object.entries(pieces).map(([id,def])=><button key={id} title={def.rule} onClick={()=>{setSelectedHand(id);setSelectedBoard(null)}} className={`pieceBtn ${selectedHand===id&&!selectedBoard?"active":""}`}><div className="pieceName">{def.glyph} {def.name} ×{state.supply[myColor||state.turn]?.[id]??0}</div><div className="pieceRule">{def.rule}</div></button>)}</div>
      <div className="row">
        <button className="btn secondary" onClick={async()=>setRoom(await requestUndo(room.code,player.id))}>Request undo</button>
        <button className="btn secondary" onClick={async()=>setRoom(await offerDraw(room.code,player.id))}>Offer draw</button>
        <button className="btn danger" onClick={async()=>setRoom(await resign(room.code,player.id))}>Resign</button>
      </div>
      {room.state.undoRequest && room.state.undoRequest.by!==player.id && <div className="panel"><b>Opponent requests undo</b><div className="row"><button className="btn" onClick={async()=>setRoom(await respondUndo(room.code,true))}>Approve</button><button className="btn secondary" onClick={async()=>setRoom(await respondUndo(room.code,false))}>Decline</button></div></div>}
      {room.state.drawOffer && room.state.drawOffer.by!==player.id && <div className="panel"><b>Opponent offers draw</b><div className="row"><button className="btn" onClick={async()=>setRoom(await respondDraw(room.code,true))}>Accept</button><button className="btn secondary" onClick={async()=>setRoom(await respondDraw(room.code,false))}>Decline</button></div></div>}
      <div><b>Replay</b><input className="slider" type="range" min="0" max={room.state.moves.length} value={scrub??room.state.moves.length} onChange={e=>setScrub(Number(e.target.value))}/><div className="muted">Turn {scrub??room.state.moves.length} / {room.state.moves.length}</div><button className="btn secondary" onClick={()=>setScrub(null)}>Return live</button></div>
    </div>
    <div className="panel boardWrap" onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,pan}}} onPointerMove={e=>{if(drag.current)setPan({...pan,x:drag.current.pan.x+(e.clientX-drag.current.x),y:drag.current.pan.y+(e.clientY-drag.current.y)})}} onPointerUp={()=>drag.current=null} onWheel={e=>{e.preventDefault();setPan({...pan,z:Math.max(.55,Math.min(2.5,pan.z+(e.deltaY<0?.08:-.08)))})}}>
      {!isMyTurn && !finished && scrub==null && <div className="overlay"><div className="toast">Waiting for opponent</div></div>}
      {finished && <div className="celebrate"><div className="card"><h1>{room.state.status==="draw"||state.draw?"Draw":`${state.winner||room.state.winner} wins!`}</h1><button className="btn" onClick={doRematch}>Rematch</button></div></div>}
      <svg viewBox={`${minX-pan.x} ${minY-pan.y} ${(maxX-minX)/pan.z} ${(maxY-minY)/pan.z}`}>
        {cells.map(key0=>{ const {q,r}=p(key0), {x,y}=xy(q,r), st=state.board[key0], pc=top(st), type=pc?.[1], def=type&&ALL_PIECES[type], hi=highs.has(key0), selected=selectedBoard===key0, lm=lastTo===key0; const white=pc?.[0]==="W"; return <g key={key0} onClick={()=>cellClick(key0)} style={{cursor:"pointer"}}>
          <motion.polygon points={poly()} transform={`translate(${x},${y})`} initial={{scale:.9,opacity:0}} animate={{scale:1,opacity:1}} fill={pc?(white?"#f7efe0":"#201914"):(hi?(state.turn==="W"?"#fff1c4":"#6a5a4a"):"#2a211a")} stroke={selected?"#f6d37b":lm?"#7dd3fc":hi?(state.turn==="W"?"#f6d37b":"#d4a373"):"rgba(255,255,255,.22)"} strokeWidth={selected||lm?5:hi?3:1.5}/>
          {hi&&!pc&&<circle cx={x} cy={y} r="12" fill={state.turn==="W"?"rgba(255,255,255,.45)":"rgba(0,0,0,.28)"}/>}
          {pc&&<><text x={x} y={y-4} textAnchor="middle" fontSize="28" fill={white?"#201914":"#fff"} fontWeight="900">{def?.glyph}</text><text x={x} y={y+20} textAnchor="middle" fontSize="10" fill={white?"#5d5147":"#e6dbc9"} fontWeight="800">{def?.name}</text>{st.length>1&&<text x={x+24} y={y-23} fontSize="12" fill={white?"#201914":"#fff"} fontWeight="900">×{st.length}</text>}</>}
        </g>})}
      </svg>
    </div>
  </div>
}

function App(){
  const [player,setPlayer]=useState(playerObj()), [settings,setSettings]=useState({expansions:{mosquito:true,ladybug:true,pillbug:true}}), [room,setRoom]=useState(null);
  useEffect(()=>{ const c=new URLSearchParams(location.search).get("room"); if(c&&hasSupabase) joinRoom(c,player).then(r=>{localStorage.setItem("ph_last_room",c); setRoom(r)}).catch(()=>{}); },[]);
  if(!room) return <Lobby settings={settings} setSettings={setSettings} player={player} setPlayer={setPlayer} setRoom={setRoom}/>;
  if(room.state.status==="lobby") return <RoomLobby room={room} setRoom={setRoom} player={player}/>;
  return <Game room={room} setRoom={setRoom} player={player}/>;
}
createRoot(document.getElementById("root")).render(<App/>);
