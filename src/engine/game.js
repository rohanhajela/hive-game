
export const DIRS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
export const BASE_PIECES = {
  Q:{name:"Queen", count:1, rule:"Moves 1 space around the hive.", glyph:"♛"},
  B:{name:"Beetle", count:2, rule:"Moves 1; can climb onto stacks.", glyph:"◆"},
  G:{name:"Grasshopper", count:3, rule:"Jumps over a continuous straight line.", glyph:"▲"},
  S:{name:"Spider", count:2, rule:"Slides exactly 3 spaces.", glyph:"✦"},
  A:{name:"Ant", count:3, rule:"Slides around the hive any distance.", glyph:"●"},
};
export const EXPANSION_PIECES = {
  M:{name:"Mosquito", count:1, expansion:"mosquito", rule:"Copies an adjacent piece's movement; on top acts like Beetle.", glyph:"✹"},
  L:{name:"Ladybug", count:1, expansion:"ladybug", rule:"Moves 2 on top of hive, then 1 down.", glyph:"✿"},
  P:{name:"Pillbug", count:1, expansion:"pillbug", rule:"Moves 1; special carry ability can be added later.", glyph:"⬢"},
};
export const ALL_PIECES = {...BASE_PIECES, ...EXPANSION_PIECES};

export function k(q,r){ return `${q},${r}` }
export function p(k0){ const [q,r]=k0.split(",").map(Number); return {q,r} }
export function nbs(q,r){ return DIRS.map(([dq,dr])=>k(q+dq,r+dr)) }
export function top(stack){ return stack?.[stack.length-1] || null }
export function cloneState(s){ return JSON.parse(JSON.stringify(s)) }

export function pieceSet(settings={}) {
  const out = {...BASE_PIECES};
  for (const [id, def] of Object.entries(EXPANSION_PIECES)) if (settings?.expansions?.[def.expansion]) out[id]=def;
  return out;
}
export function initialState(settings={}) {
  const supply = { W:{}, B:{} };
  const pieces = pieceSet(settings);
  for (const id of Object.keys(pieces)) { supply.W[id]=pieces[id].count; supply.B[id]=pieces[id].count; }
  return { board:{}, supply, turn:"W", ply:0, settings, winner:null, draw:false };
}
export function occupied(board){ return Object.keys(board).filter(x=>board[x]?.length) }
export function hasQueen(state, player){ return Object.values(state.board).some(st=>st.some(pc=>pc[0]===player && pc[1]==="Q")) }
export function queenKey(state, player){ for (const [key, st] of Object.entries(state.board)) if (st.some(pc=>pc[0]===player && pc[1]==="Q")) return key; return null }
export function connected(keys) {
  const all = [...keys]; if (all.length<=1) return true;
  const set = new Set(all), seen = new Set([all[0]]), q=[all[0]];
  while(q.length){ const cur=q.shift(); const {q:aq,r}=p(cur); for(const nk of nbs(aq,r)) if(set.has(nk)&&!seen.has(nk)){seen.add(nk);q.push(nk)}}
  return seen.size===set.size;
}
export function removalKeepsHive(state, from) {
  const st = state.board[from]; if(!st?.length) return false;
  if(st.length>1) return true;
  const set = new Set(occupied(state.board)); set.delete(from); return connected(set);
}
export function gateOpen(board, from, to) {
  const a=p(from), b=p(to); const idx=DIRS.findIndex(([dq,dr])=>a.q+dq===b.q && a.r+dr===b.r); if(idx<0) return false;
  const left = k(a.q+DIRS[(idx+5)%6][0], a.r+DIRS[(idx+5)%6][1]);
  const right = k(a.q+DIRS[(idx+1)%6][0], a.r+DIRS[(idx+1)%6][1]);
  return !(board[left]?.length && board[right]?.length);
}
export function emptyNeighbors(board){ const out=new Set(); for(const key0 of occupied(board)){const {q,r}=p(key0); for(const nk of nbs(q,r)) if(!board[nk]?.length) out.add(nk)} return [...out] }
export function legalPlacements(state, player=state.turn) {
  const occ = occupied(state.board);
  if(occ.length===0) return [k(0,0)];
  const empties = emptyNeighbors(state.board);
  if(state.ply===1) return empties;
  return empties.filter(key0 => {
    const {q,r}=p(key0);
    let own=false, opp=false;
    for(const nk of nbs(q,r)){ const t=top(state.board[nk]); if(t){ if(t[0]===player) own=true; else opp=true; } }
    return own && !opp;
  });
}
export function slideReach(tempState, from, max=Infinity, exact=null) {
  const out=new Set(), seen=new Set([`${from}@0`]), queue=[{key:from,d:0}];
  while(queue.length){
    const {key:key0,d}=queue.shift(); if(d>=max) continue;
    const {q,r}=p(key0);
    for(const nk of nbs(q,r)){
      if(tempState.board[nk]?.length) continue;
      if(!gateOpen(tempState.board, key0, nk)) continue;
      const touches = nbs(p(nk).q,p(nk).r).some(x=>x!==key0 && tempState.board[x]?.length);
      if(!touches) continue;
      const mark=`${nk}@${d+1}`; if(seen.has(mark)) continue; seen.add(mark);
      if(exact==null || d+1===exact) out.add(nk);
      queue.push({key:nk,d:d+1});
    }
  }
  return [...out];
}
export function hopperMoves(tempState, from) {
  const {q,r}=p(from); const out=[];
  for(const [dq,dr] of DIRS){ let cq=q+dq, cr=r+dr, jumped=false; while(tempState.board[k(cq,cr)]?.length){ jumped=true; cq+=dq; cr+=dr; } if(jumped) out.push(k(cq,cr)); }
  return out;
}
export function beetleMoves(state, tempState, from) {
  const {q,r}=p(from); const elevated = (state.board[from]?.length||0)>1;
  return nbs(q,r).filter(nk => elevated || state.board[nk]?.length || (!tempState.board[nk]?.length && gateOpen(tempState.board, from, nk)));
}
export function ladybugMoves(state, from) {
  const res=new Set();
  function dfs(pos, d, seen){
    if(d===3){ if(!state.board[pos]?.length) res.add(pos); return; }
    const {q,r}=p(pos);
    for(const nk of nbs(q,r)){
      if(seen.has(`${nk}@${d}`)) continue;
      const occupiedStep = state.board[nk]?.length;
      if(d<2 && occupiedStep) dfs(nk,d+1,new Set([...seen,`${nk}@${d}`]));
      if(d===2 && !occupiedStep) dfs(nk,d+1,new Set([...seen,`${nk}@${d}`]));
    }
  }
  dfs(from,0,new Set());
  return [...res].filter(x=>x!==from);
}
export function mosquitoMoves(state, tempState, from) {
  if((state.board[from]?.length||0)>1) return beetleMoves(state,tempState,from);
  const {q,r}=p(from); const adj = new Set();
  for(const nk of nbs(q,r)){ const t=top(state.board[nk]); if(t) adj.add(t[1]); }
  const out = new Set();
  for(const type of adj){ for(const mv of movementByType(state,tempState,from,type,true)) out.add(mv); }
  return [...out];
}
export function movementByType(state, tempState, from, type, mosquitoCopy=false) {
  if(type==="Q" || type==="P") return slideReach(tempState, from, 1, 1);
  if(type==="B") return beetleMoves(state,tempState,from);
  if(type==="G") return hopperMoves(tempState,from);
  if(type==="S") return slideReach(tempState,from,3,3);
  if(type==="A") return slideReach(tempState,from,40,null).filter(x=>x!==from);
  if(type==="L") return ladybugMoves(state,from);
  if(type==="M" && !mosquitoCopy) return mosquitoMoves(state,tempState,from);
  return [];
}
export function legalMovesFrom(state, from) {
  const piece=top(state.board[from]); if(!piece || piece[0]!==state.turn) return [];
  if(!hasQueen(state,state.turn)) return [];
  if(!removalKeepsHive(state,from)) return [];
  const temp=cloneState(state); const moving=temp.board[from].pop(); if(!temp.board[from].length) delete temp.board[from];
  return movementByType(state,temp,from,piece[1]);
}
export function surrounded(state, player){ const qk=queenKey(state,player); if(!qk) return false; const {q,r}=p(qk); return nbs(q,r).every(nk=>state.board[nk]?.length) }
export function updateWinner(state){ const w=surrounded(state,"W"), b=surrounded(state,"B"); state.draw = w&&b; state.winner = state.draw ? null : w ? "B" : b ? "W" : null; return state; }

export function encodeMove(m){ return m.t==="p" ? `p:${m.c}:${m.to}` : `m:${m.from}>${m.to}` }
export function decodeMove(s){ const [t, rest]=s.split(":"); if(t==="p"){ const [c,to]=rest.split(":"); return {t:"p", c, to}; } const [from,to]=rest.split(">"); return {t:"m", from, to}; }

export function applyMove(state, move, opts={validate:true}) {
  const s=cloneState(state);
  if(s.winner || s.draw) throw new Error("Game is over");
  if(move.t==="p"){
    const legal=legalPlacements(s,s.turn);
    if(opts.validate && !legal.includes(move.to)) throw new Error("Illegal placement");
    if(opts.validate && (s.supply[s.turn][move.c]||0)<=0) throw new Error("No pieces left");
    const playerCount = Object.values(s.board).flat().filter(pc=>pc[0]===s.turn).length;
    if(opts.validate && playerCount>=3 && !hasQueen(s,s.turn) && move.c!=="Q") throw new Error("Queen must be placed by fourth move");
    s.board[move.to]=s.board[move.to]||[];
    s.board[move.to].push(`${s.turn}${move.c}${s.ply}`);
    s.supply[s.turn][move.c]--;
  } else if(move.t==="m"){
    const legal=legalMovesFrom(s,move.from);
    if(opts.validate && !legal.includes(move.to)) throw new Error("Illegal move");
    const pc=s.board[move.from].pop(); if(!s.board[move.from].length) delete s.board[move.from];
    s.board[move.to]=s.board[move.to]||[]; s.board[move.to].push(pc);
  } else throw new Error("Unknown move");
  s.turn=s.turn==="W"?"B":"W"; s.ply++;
  return updateWinner(s);
}
export function replay(settings, moves, upto=moves.length) {
  let s=initialState(settings);
  for(let i=0;i<Math.min(upto,moves.length);i++) s=applyMove(s, typeof moves[i]==="string"?decodeMove(moves[i]):moves[i], {validate:true});
  return s;
}
