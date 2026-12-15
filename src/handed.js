// The model is authored with X across the body and +Y toward the bridge.
// Base "study" pose: the guitar stands upright (neck up, body down), deck
// facing +Z. With rotation.z = PI the string order is mirrored so low E
// (string 0) sits on the viewer's left and high e on the right — a standard
// right-handed guitar seen from the front.
export const BASE_POSE = {
  rotationZ: Math.PI,
  position: [0, 312, 0],
};

export function applyBasePose(guitar) {
  guitar.rotation.z = BASE_POSE.rotationZ;
  guitar.position.set(...BASE_POSE.position);
  guitar.updateMatrixWorld(true);
}

// Chord-mode "lying in front of the player" pose: from the upright base the
// instrument swings a quarter turn (neck left, body right) and lays nearly flat
// (soundboard tipped up toward the viewer by a small angle, ~13°). The swing
// pivots around local (0, pivotLocalY, 0) so the guitar turns in place instead
// of sliding.
export const CHORD_POSE = {
  deltaZ: Math.PI / 2,
  tiltX: -1.35,
  // World point the local pivot maps to at t=0 (BASE position of local (0, 380, 0)).
  pivot: [0, -68, 0],
  pivotLocalY: 380,
};

// Fret-play mode shares the horizontal pose but tips the deck a little more
// toward the viewer so the whole fretboard is easy to read and click.
export const FRET_POSE = {
  ...CHORD_POSE,
  tiltX: -1.18,
};

// Pose for player-mode blend t in [0, 1]. Rotation order is XYZ (THREE default),
// so the Z swing orients the neck and the X tilt leans the deck to the camera.
export function chordPoseAt(t, pose = CHORD_POSE) {
  const d = pose.deltaZ * t;
  const rz = BASE_POSE.rotationZ + d;
  const rx = pose.tiltX * t;
  const L = pose.pivotLocalY;
  const cy = Math.cos(rz), sy = Math.sin(rz);
  const ca = Math.cos(rx), sa = Math.sin(rx);
  return {
    rx,
    rz,
    px: pose.pivot[0] + L * sy,
    py: pose.pivot[1] - L * cy * ca,
    pz: pose.pivot[2] - L * cy * sa,
  };
}
