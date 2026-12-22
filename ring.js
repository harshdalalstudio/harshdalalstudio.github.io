// Where each card stands on the carousel, in card units (a case is .93 wide and .12 thick).
export const COUNT = 5, STEP = Math.PI * 2 / COUNT;
export function place(i, spin) {
  const a = i * STEP + spin, s = Math.sin(a), c = Math.cos(a);
  // Cards lean outward with the ring but never turn their backs. The far side sits higher, so it shows above the front.
  return { x: 1.05 * s, y: -.2 * c, z: c, yaw: .62 * s, near: (1 + c) / 2 };
}
