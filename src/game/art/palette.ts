/** Muted, inky palette. Hex strings for canvas, numbers for Phaser tints. */
export const PALETTE = {
  ink: '#14100e',
  void: '#0d0b0a',
  paper: '#e8dcc4',
  paperShade: '#c9b99b',
  bone: '#d8cfb8',
  earth: '#2b2620',
  earthLight: '#363026',
  moss: '#3d4a2c',
  mossLight: '#56663a',
  bark: '#3a2c22',
  barkDark: '#241a14',
  pine: '#1f2a22',
  pineLight: '#2c3b2e',
  cloth: '#2a2833',
  clothLight: '#3a3745',
  leather: '#6b4a2e',
  leatherDark: '#4d331f',
  iron: '#6d7078',
  ironLight: '#9a9da3',
  rust: '#7a4a2a',
  ember: '#e8742a',
  emberLight: '#ffb35c',
  blood: '#7a1c1c',
  fog: '#2a2a33',
  water: '#16262a',
  waterLight: '#24393c',
  shard: '#bfe3ef',
  thorn: '#3b2a2e',
  thornLight: '#5a3e42',
  rot: '#4f5a3c',
  rotDark: '#333b27',
  lantern: '#ffd27a',
} as const;

export const TINT = {
  hurt: 0xff8a7a,
  telegraph: 0xffb35c,
  white: 0xffffff,
} as const;

/** Textures are drawn at this multiple of their on-screen size. */
export const RES = 2;
