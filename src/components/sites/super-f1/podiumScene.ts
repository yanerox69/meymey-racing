// El podio de la Gran Copa: los tres primeros en sus escalones, los otros siete aplaudiendo y una lluvia de confeti.
import * as THREE from "three";
import { growFur } from "./fur";
import { CONFETTI, podiumSpot, STEP_HIGH } from "./game";
import { ROSTER, type CharacterId } from "./roster";
import { signTexture } from "./scene";
import { buildToon, cheer, type Person } from "./toon";
import { ball, block, cord, rod, toonMesh } from "./toonParts";
import type { World } from "./world";

/** Alto y lado de cada escalón, del primero al tercero. */
const STEPS = [{ high: STEP_HIGH, z: 0 }, { high: 0.62, z: -1.7 }, { high: 0.42, z: 1.7 }];
const PRIZES = [0xffc928, 0xdfe6ee, 0xe0935a]; // oro, plata y bronce
const PAPERS = [0xff5a5f, 0xffd23f, 0x2ec4b6, 0x3a86ff, 0xff7fb5, 0x9b5de5];
const [PIECES, CEILING] = [420, 7]; // papelitos y metros desde los que caen

function trophy(colour: number) {
  return toonMesh([
    rod(0.11, 0.13, 0.07, [0, 0.035, 0], 0x6b4a8a), rod(0.03, 0.05, 0.12, [0, 0.12, 0], colour), rod(0.14, 0.06, 0.2, [0, 0.27, 0], colour), ball([0.14, 0.03, 0.14], [0, 0.37, 0], colour),
    ...[1, -1].map((side) => cord([[0, 0.34, side * 0.13], [0, 0.32, side * 0.23], [0, 0.22, side * 0.09]], 0.018, colour)),
  ]);
}

/** `order`: los diez por orden de llegada. */
export function buildPodium(parent: THREE.Object3D, world: World, order: CharacterId[], random: () => number) {
  const { x, y, z, heading } = podiumSpot(world);
  const group = new THREE.Group();
  group.position.set(x, z, -y);
  group.rotation.y = heading;
  parent.add(group);

  STEPS.forEach(({ high, z: side }, n) => {
    const step = toonMesh([block([1.5, high, 1.62], [0, high / 2, side], [0xff6b6b, 0x4cc3f5, 0x8ac926][n], undefined, 0.06)]);
    const name = ROSTER[order[n]].name;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.5, Math.min(0.38, high - 0.04)), new THREE.MeshBasicMaterial({ map: signTexture(`${n + 1}  ${name}`, "", "#3a2a5a") }));
    face.position.set(0.765, high / 2, side);
    face.rotation.y = Math.PI / 2;
    group.add(step, face);
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), new THREE.MeshBasicMaterial({ map: signTexture("La Guaira Grand Cup", "MeyMey Racing", "#e8323f") }));
  board.position.set(-1.6, 3.4, 0);
  board.rotation.y = Math.PI / 2;
  group.add(board, toonMesh([-3, 3].map((side) => rod(0.08, 0.08, 4.2, [-1.7, 2.1, side], 0xffc928))));

  const winners = STEPS.map(({ z: side }, n) => {
    const person = buildToon(order[n]);
    growFur(person.figure);
    const cup = trophy(PRIZES[n]);
    cup.scale.setScalar(n ? 0.85 : 1.15);
    person.figure.position.z = side;
    person.figure.add(cup);
    group.add(person.figure);
    return { person, cup };
  });
  const friends = order.slice(STEPS.length).map((id, n, all) => {
    const person = buildToon(id);
    const spread = (n - (all.length - 1) / 2) / all.length;
    person.figure.position.set(4.6 - Math.abs(spread) * 1.6, 0, spread * 8.4);
    person.figure.rotation.y = Math.PI; // de cara al podio
    group.add(person.figure);
    return person;
  });

  const papers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.07), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PIECES);
  papers.frustumCulled = false;
  const flights = Array.from({ length: PIECES }, (_, n) => {
    papers.setColorAt(n, new THREE.Color(PAPERS[n % PAPERS.length]));
    return { x: (random() - 0.35) * 9, z: (random() - 0.5) * 11, wait: random() * 3, fall: 1 + random() * 0.9, turn: random() * 6.28 };
  });
  group.add(papers);
  const helper = new THREE.Object3D();
  const rain = (film: number) => {
    papers.visible = film > CONFETTI.pop;
    if (!papers.visible) return;
    flights.forEach(({ x: px, z: pz, wait, fall, turn }, n) => {
      const age = film - CONFETTI.pop - wait;
      const drop = Math.max(0, age) * fall;
      const again = film < CONFETTI.end ? drop % CEILING : drop;
      helper.position.set(px + Math.sin(age * 2 + turn) * 0.3, age < 0 ? -9 : Math.max(0.02, CEILING - again), pz + Math.cos(age * 1.6 + turn) * 0.3);
      helper.rotation.set(age * 4 + turn, turn, age * 3);
      helper.updateMatrix();
      papers.setMatrixAt(n, helper.matrix);
    });
    papers.instanceMatrix.needsUpdate = true;
  };

  let clock = 0;
  const raise = ({ right, left, figure }: Person, cup: THREE.Mesh, lift: number) => {
    for (const [arm, side] of [[right, 1], [left, -1]] as const) {
      arm.shoulder.rotation.set(side * 0.28, 0, 0.9 + lift * 1.75);
      arm.elbow.rotation.z = 0.6 - lift * 0.45;
    }
    cup.position.set(0.42 - lift * 0.36 + Math.sin(lift * Math.PI) * 0.32, /* rodea la cara */ 0.72 + lift * 0.88, 0);
    figure.rotation.y = Math.sin(clock * 1.4) * 0.1;
  };
  const point = (px: number, py: number, pz: number) => group.localToWorld(new THREE.Vector3(px, py, pz));
  return {
    hide: () => { group.visible = false; },
    /** `film`: segundos de la entrega. */
    update(film: number, seconds: number) {
      clock += seconds;
      group.visible = true;
      const lift = THREE.MathUtils.smoothstep(film, 1.5, 3);
      winners.forEach(({ person, cup }, n) => {
        person.figure.position.y = STEPS[n].high;
        if (film > CONFETTI.pop) cheer(person, clock, n);
        raise(person, cup, lift);
      });
      const behind = film >= CONFETTI.behind; // antes taparían la cámara, que mira desde su sitio
      friends.forEach((person, n) => { person.figure.visible = behind; person.figure.position.y = 0; cheer(person, clock, n); });
      rain(film);
    },
    /** De frente a los tres, luego cerca de quien gana y al final desde atrás, con los amigos saludando. */
    lens(film: number, aspect: number) {
      group.updateWorldMatrix(true, false);
      const wide = aspect < 1 ? 1.75 : 1;
      if (film < CONFETTI.grab) return { eye: point((5.4 + film * 0.06) * wide, 1.7, 1.6 - film * 0.25), look: point(0, 1.55, 0), angle: 46 };
      if (film < CONFETTI.behind) return { eye: point(3.1 * wide, 2.2, 0.7), look: point(0, 1.9, 0), angle: 42 };
      return { eye: point(-4.2 * wide, 3.5, 2 - (film - CONFETTI.behind) * 0.2), look: point(3, 1.2, 0), angle: 50 };
    },
    dispose() {
      parent.remove(group);
      group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      papers.dispose();
    },
  };
}
