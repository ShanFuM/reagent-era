import type { ChemistId } from './chemists';
import type { Attack, SeatIndex } from './rules';

export const ROOM_CODE = /^[A-HJ-NP-Z2-9]{8}$/;
export const SOCKET_PROTOCOL = 'reagent-duel.v1';
export type Phase = 'lobby' | 'plan' | 'reveal' | 'finish';
export type Winner = SeatIndex | 'draw' | null;
export interface Ticket { code: string; token: string }
export interface SeatView {
  chemist: ChemistId | null;
  ready: boolean;
  online: boolean;
  locked: boolean;
  hp: number;
  uses: number;
}
export interface RoundRecord {
  round: number;
  attacks: [Attack, Attack];
  hp: [number, number];
}
export interface MatchResult {
  chemists: [ChemistId, ChemistId];
  completedRounds: number;
  history: RoundRecord[];
}
export interface RoomView {
  code: string;
  seat: SeatIndex;
  phase: Phase;
  players: [SeatView, SeatView | null];
  hand: string[];
  pending: string | null;
  round: number;
  match: number;
  deadline: number;
  serverTime: number;
  winner: Winner;
  forfeit: boolean;
  attacks: [Attack, Attack] | null;
  difficultyDamage?: boolean;
  rebalancedBlessings?: boolean;
  swapReward?: string[];
  result?: MatchResult;
  swaps: string[][];
}
export type ServerEvent =
  | { type: 'room'; room: RoomView }
  | { type: 'error'; message: string };
export type ClientAction =
  | { type: 'chemist'; id: ChemistId }
  | { type: 'ready'; value: boolean; chemist?: ChemistId }
  | { type: 'select'; match: number; round: number; cards: string[] }
  | { type: 'cancel'; match: number; round: number }
  | { type: 'lock'; match: number; round: number; coefficients: number[] | null }
  | { type: 'swap'; match: number; round: number; index: number; id: string }
  | { type: 'forfeit'; match: number };
