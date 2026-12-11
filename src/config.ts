export const H = 720;
export const FLOOR = 622;
export const NET_H = 204;             // net top above floor
export const HALF = 500;              // court half length in px
export const G_BALL = 1450;           // ball gravity px/s^2
export const G_PLAYER = 2300;
export const BALL_R = 12;
export const KMH = 0.128;             // px/s -> displayed km/h

export type CourtId = 'arena' | 'rooftop' | 'beach';

export interface CharDef {
  id: string;
  name: string;
  number: number;
  color: number;       // trail / accent
  jersey: number;
  jersey2: number;
  skin: number;
  hair: number;
  hairStyle: 'spiky' | 'bob' | 'ponytail' | 'buzz';
  portrait: string;    // texture key
  voice: string;       // voice clip prefix
  height: number;      // body scale
}

export const CHARS: Record<string, CharDef> = {
  ace: { id: 'ace', name: 'REN', number: 7, color: 0x36e2ff, jersey: 0x14204a, jersey2: 0x36e2ff, skin: 0xe9b48c, hair: 0x15161c, hairStyle: 'spiky', portrait: 'p_ace', voice: 'ren', height: 1.24 },
  setter: { id: 'setter', name: 'YUKI', number: 3, color: 0xa98bff, jersey: 0x14204a, jersey2: 0xa98bff, skin: 0xf1c7a6, hair: 0xe6e8f0, hairStyle: 'bob', portrait: 'p_setter', voice: 'yuki', height: 1.16 },
  rival: { id: 'rival', name: 'KAEDE', number: 1, color: 0xff5a2a, jersey: 0x141414, jersey2: 0xff6a2a, skin: 0xd99f78, hair: 0x8e1830, hairStyle: 'ponytail', portrait: 'p_rival', voice: 'kaede', height: 1.21 },
  wall: { id: 'wall', name: 'DOMA', number: 12, color: 0xffc93d, jersey: 0x141414, jersey2: 0xffc93d, skin: 0xe0ad86, hair: 0xb08a4a, hairStyle: 'buzz', portrait: 'p_wall', voice: 'doma', height: 1.36 },
};

export const TEAM_COLORS = [0x36e2ff, 0xff5a2a];

export interface Layout {
  W: number;
  netX: number;
  courtL: number;
  courtR: number;
  netTop: number;
}

export function makeLayout(W: number): Layout {
  const netX = W / 2;
  return { W, netX, courtL: netX - HALF, courtR: netX + HALF, netTop: FLOOR - NET_H };
}

// ---- 2.5D court: depth runs from the back line (far, top of screen) to the front line (near).
// Physics keeps a side-view height coordinate where FLOOR is the ground; depth z just shifts things on screen.
export const FAR_Y = 548;        // screen y of the back line
export const NEAR_Y = 682;       // screen y of the front line
export const DEPTH = NEAR_Y - FAR_Y;
export const ZTOL = 30;          // how close in depth a player must be to play the ball
export const groundY = (z: number) => FAR_Y + z;
export const zOffset = (z: number) => groundY(z) - FLOOR;
export const depthScale = (z: number) => 0.9 + 0.16 * (z / DEPTH);
export const SKEW = 0.5;          // oblique slant: screen x shift per unit of depth
export const zx = (z: number) => (z - DEPTH / 2) * SKEW;
