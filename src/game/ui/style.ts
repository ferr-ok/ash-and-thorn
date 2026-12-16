export const FONT = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, "Times New Roman", serif';

export function textStyle(size: number, color = '#e8dcc4', extra: Phaser.Types.GameObjects.Text.TextStyle = {}): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: FONT,
    fontSize: `${Math.round(size)}px`,
    color,
    stroke: '#0d0b0a',
    strokeThickness: Math.max(2, Math.round(size / 6)),
    ...extra,
  };
}
