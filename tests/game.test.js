
import { describe, it, expect } from "vitest";
import { initialState, applyMove, legalPlacements, legalMovesFrom, replay } from "../src/engine/game";

describe("core rules", () => {
  it("starts with only origin placement", () => {
    expect(legalPlacements(initialState()).includes("0,0")).toBe(true);
  });
  it("forces queen by fourth player move", () => {
    let s=initialState();
    s=applyMove(s,{t:"p",c:"A",to:"0,0"});
    s=applyMove(s,{t:"p",c:"A",to:"1,0"});
    s=applyMove(s,{t:"p",c:"B",to:"-1,0"});
    s=applyMove(s,{t:"p",c:"B",to:"2,0"});
    s=applyMove(s,{t:"p",c:"G",to:"-2,0"});
    s=applyMove(s,{t:"p",c:"G",to:"3,0"});
    expect(()=>applyMove(s,{t:"p",c:"S",to:"-3,0"})).toThrow();
  });
  it("replay produces deterministic state", () => {
    const moves=[{t:"p",c:"Q",to:"0,0"},{t:"p",c:"Q",to:"1,0"}];
    const s=replay({},moves);
    expect(s.ply).toBe(2);
    expect(s.turn).toBe("W");
  });
  it("prevents moving before queen", () => {
    let s=initialState();
    s=applyMove(s,{t:"p",c:"A",to:"0,0"});
    s=applyMove(s,{t:"p",c:"Q",to:"1,0"});
    expect(legalMovesFrom(s,"0,0").length).toBe(0);
  });
});
