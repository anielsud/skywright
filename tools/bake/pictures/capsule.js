// Painters of the game's stored pictures (tools/bake/pictures.py): the round capsules' padding and screens.
function quilt() { // diamond-quilted padding, 25 cm a diamond
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, 64, 64);
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 34); gr.addColorStop(0, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#80858c'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke();
  for (const [x, y] of [[0, 32], [32, 0], [64, 32], [32, 64]]) { g.fillStyle = '#5d6168'; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); }
  return c;
}
// the panel's screens: a trajectory arc, a fuel gauge, a little Earth (drawn once, glowing)
function screenTex(kind) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 88; const g = c.getContext('2d');
  g.fillStyle = '#04120c'; g.fillRect(0, 0, 128, 88); g.lineWidth = 3; g.lineCap = 'round';
  if (kind === 0) { g.strokeStyle = '#2bd96b'; g.beginPath(); g.moveTo(10, 80); g.quadraticCurveTo(40, 6, 118, 14); g.stroke(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(52, 30, 5, 0, 7); g.fill(); g.strokeStyle = 'rgba(43,217,107,0.35)'; g.lineWidth = 1; for (let x = 0; x < 128; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 88); g.stroke(); } }
  else if (kind === 1) { g.fillStyle = '#1a1206'; g.fillRect(0, 0, 128, 88); g.strokeStyle = '#ffa726'; g.beginPath(); g.arc(64, 70, 46, Math.PI, 2 * Math.PI); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(64, 70); g.lineTo(94, 36); g.stroke(); g.fillStyle = '#ffa726'; g.font = 'bold 16px sans-serif'; g.fillText('FUEL', 44, 86); }
  else { g.fillStyle = '#020a18'; g.fillRect(0, 0, 128, 88); g.fillStyle = '#1f6fd1'; g.beginPath(); g.arc(64, 44, 34, 0, 7); g.fill(); g.fillStyle = '#3fbf5a'; for (const [x, y, r] of [[52, 34, 12], [76, 52, 10], [70, 28, 6]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.strokeStyle = '#9fd4ff'; g.lineWidth = 2; g.beginPath(); g.ellipse(64, 44, 54, 14, -0.3, 0, 7); g.stroke(); }
  return c;
}
export const from = {};
export const paint = { 'capsule-quilt': quilt, 'capsule-screen0': () => screenTex(0), 'capsule-screen1': () => screenTex(1), 'capsule-screen2': () => screenTex(2) };
