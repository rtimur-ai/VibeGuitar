// Right-handed guitar pose: neck to the left, body to the right, low E on top
// when viewed from the player's side. The model is authored with X across the
// body and +Y toward the bridge, so rotating -90° about Z gives that layout.
export const RIGHT_HAND = {
  rotationZ: -Math.PI / 2,
  position: [-312.5, 0, 0],
};

export function applyHandedness(guitar, { right = true } = {}) {
  if (right) {
    guitar.rotation.z = RIGHT_HAND.rotationZ;
    guitar.position.set(...RIGHT_HAND.position);
  } else {
    guitar.rotation.z = Math.PI;
    guitar.position.set(0, 312, 0);
  }
  guitar.updateMatrixWorld(true);
}

// Legacy showcase coordinates assumed rotation PI + position (0, 312, 0).
// Convert camera points defined there into the right-handed layout (rotation
// -PI/2): delta = +PI/2 about Z, plus the new model offset.
const OLD_POS = [0, 312, 0];
export function convertLegacyPoint([x, y, z]) {
  const dx = x - OLD_POS[0], dy = y - OLD_POS[1];
  return [-dy + RIGHT_HAND.position[0], dx + RIGHT_HAND.position[1], z + RIGHT_HAND.position[2]];
}

// Chord-mode "player's eye" pose: the instrument turns slightly on its pivot
// (headstock up-left, body down-right) and tips its top toward the camera,
// as if you were looking down at the guitar in your hands.
export const CHORD_POSE = {
  deltaZ: -0.35,
  tiltX: -0.66,
  pivot: [67.5, 0, 0],
  pivotLocalY: 380,
};
