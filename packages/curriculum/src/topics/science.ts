import { docFromContours, docFromLayers, docFromMolecule } from "@unseen/engine";
import { topic } from "../build";
import type { Topic } from "../types";

/** Chemistry, biology and geography (F31): molecules, cross sections and contour maps. */

/** Two hills 3 km apart: the west one 400 metres, the east one 300 metres, with a pass between. */
export const TWO_HILLS = "400*exp(-((x+1.5)^2+y^2)/1.2) + 300*exp(-((x-1.5)^2+y^2)/1.2)";

export function science(): Topic[] {
  return [
    topic({
      id: "g9-chem-water-and-carbon-dioxide",
      level: "grade-9-10",
      subject: "chemistry",
      title: "Molecules: water and carbon dioxide",
      aliases: ["molecule", "molecules", "water", "h2o", "carbon dioxide", "co2", "covalent bond", "double bond", "molecular shape", "vsepr"],
      objectives: ["Walk a molecule atom by atom.", "Tell why water is bent and carbon dioxide is straight."],
      study: [
        "A molecule is atoms held together by covalent bonds. A single bond shares one pair of electrons, a double bond shares two.",
        "Carbon dioxide is one carbon atom with a double bond to each of two oxygen atoms. The carbon has no lone pairs, so the two bonds push as far apart as they can: the molecule is a straight line, 180 degrees.",
        "Water is one oxygen atom with a single bond to each of two hydrogen atoms. The oxygen also has two lone pairs, which push the bonds closer: water is bent, about 104.5 degrees.",
        "Walk the molecule with the arrow keys: at each atom you hear its bonds and, in words, the 3D shape around it.",
      ],
      doc: docFromMolecule({
        id: "g9-chem-water-and-carbon-dioxide",
        title: "Carbon dioxide",
        atoms: [
          { id: "o1", element: "O", at: [0, 0] },
          { id: "c", element: "C", at: [2, 0] },
          { id: "o2", element: "O", at: [4, 0] },
        ],
        bonds: [
          { a: "o1", b: "c", order: 2 },
          { a: "c", b: "o2", order: 2 },
        ],
      }),
      practice: [
        { kind: "find", prompt: "Find the carbon atom.", landmark: "c-lm" },
        { kind: "mark", prompt: "Mark both oxygen atoms.", landmarks: ["o1-lm", "o2-lm"] },
      ],
    }),
    topic({
      id: "g10-chem-ethanol",
      level: "grade-9-10",
      subject: "chemistry",
      title: "Organic molecules: ethanol",
      aliases: ["ethanol", "alcohol", "organic chemistry", "hydroxyl group", "functional group", "c2h5oh", "structural formula"],
      objectives: ["Find the functional group of an alcohol.", "Count the atoms to get the formula."],
      study: [
        "Ethanol is an alcohol. Its formula is C 2, H 6, O, written C2H5OH to show its parts.",
        "Two carbon atoms are joined in a chain. The first carbon holds three hydrogen atoms. The second holds two hydrogen atoms and the oxygen.",
        "The oxygen with its hydrogen, O H, is the hydroxyl group: the functional group that makes ethanol an alcohol.",
        "Each carbon has four single bonds, so in 3D its bonds point to the corners of a tetrahedron, 109.5 degrees apart.",
      ],
      doc: docFromMolecule({
        id: "g10-chem-ethanol",
        title: "Ethanol",
        atoms: [
          { id: "c1", element: "C", at: [0, 0] },
          { id: "c2", element: "C", at: [2, 0] },
          { id: "o", element: "O", at: [4, 0] },
          { id: "ho", element: "H", at: [5, -1] },
          { id: "h1", element: "H", at: [-1.5, 0] },
          { id: "h2", element: "H", at: [0, 1.5] },
          { id: "h3", element: "H", at: [0, -1.5] },
          { id: "h4", element: "H", at: [2, 1.5] },
          { id: "h5", element: "H", at: [2, -1.5] },
        ],
        bonds: [
          { a: "c1", b: "c2" },
          { a: "c2", b: "o" },
          { a: "o", b: "ho" },
          { a: "c1", b: "h1" },
          { a: "c1", b: "h2" },
          { a: "c1", b: "h3" },
          { a: "c2", b: "h4" },
          { a: "c2", b: "h5" },
        ],
      }),
      practice: [
        { kind: "find", prompt: "Find the oxygen atom of the hydroxyl group.", landmark: "o-lm" },
        { kind: "mark", prompt: "Mark both carbon atoms.", landmarks: ["c1-lm", "c2-lm"] },
        { kind: "connect", prompt: "Connect the oxygen to its hydrogen.", edges: [["o", "ho"]] },
      ],
    }),
    topic({
      id: "g9-bio-leaf-layers",
      level: "grade-9-10",
      subject: "biology",
      title: "Inside a leaf: the layers",
      aliases: ["leaf", "leaf structure", "photosynthesis", "palisade", "spongy mesophyll", "stomata", "cross section", "plant cells"],
      objectives: ["Name the layers of a leaf from top to bottom.", "Find where most photosynthesis happens."],
      study: [
        "A leaf cut across shows four layers.",
        "On top is the upper epidermis, one thin clear layer with a waxy cuticle that keeps water in.",
        "Under it is the palisade layer: tall cells packed with chloroplasts. Most photosynthesis happens here, near the light.",
        "Then the spongy layer: round cells with air spaces, so carbon dioxide can reach every cell.",
        "At the bottom is the lower epidermis, with stomata: small pores that open to let gases in and out.",
      ],
      doc: docFromLayers({
        id: "g9-bio-leaf-layers",
        title: "Cross section of a leaf",
        subject: "biology.plants",
        layers: [
          { name: "Upper epidermis", note: "thin and clear, with a waxy cuticle", thickness: 1 },
          { name: "Palisade layer", note: "tall cells full of chloroplasts, most photosynthesis", thickness: 2.5 },
          { name: "Spongy layer", note: "round cells with air spaces", thickness: 2 },
          { name: "Lower epidermis", note: "with stomata, pores for gases", thickness: 1 },
        ],
      }),
      practice: [
        { kind: "find", prompt: "Find the layer where most photosynthesis happens.", landmark: "layer2-lm" },
        { kind: "find", prompt: "Find the layer with the stomata.", landmark: "layer4-lm" },
      ],
    }),
    topic({
      id: "g11-bio-skin-layers",
      level: "grade-11-12",
      subject: "biology",
      title: "Human skin: epidermis, dermis and fat",
      aliases: ["skin", "epidermis", "dermis", "hypodermis", "human body", "integumentary system", "sweat glands"],
      objectives: ["Name the three layers of skin in order.", "Find the layer with sweat glands and nerve endings."],
      study: [
        "Skin has three layers.",
        "The epidermis is on the outside. Its top cells are dead and flat and are shed all the time; new cells are made at its base.",
        "The dermis is below it. It holds blood vessels, nerve endings that feel touch and heat, hair roots and sweat glands.",
        "The hypodermis is the deepest layer: fat that keeps the body warm and cushions it.",
      ],
      doc: docFromLayers({
        id: "g11-bio-skin-layers",
        title: "Cross section of skin",
        subject: "biology.human",
        layers: [
          { name: "Epidermis", note: "outer layer, dead cells on top", thickness: 1 },
          { name: "Dermis", note: "blood vessels, nerve endings, sweat glands and hair roots", thickness: 3 },
          { name: "Hypodermis", note: "fat that insulates and cushions", thickness: 2 },
        ],
      }),
      practice: [
        { kind: "find", prompt: "Find the layer with nerve endings and sweat glands.", landmark: "layer2-lm" },
        { kind: "mark", prompt: "Mark the outermost and the deepest layer.", landmarks: ["layer1-lm", "layer3-lm"] },
      ],
    }),
    topic({
      id: "g10-geo-contour-maps",
      level: "grade-9-10",
      subject: "geography",
      title: "Contour maps: hills and a pass",
      aliases: ["contour", "contours", "contour map", "topography", "topographic map", "relief map", "hills", "elevation", "saddle", "pass"],
      objectives: ["Read height from contour lines.", "Find the peaks and the pass between them."],
      study: [
        "A contour line joins points at the same height. This map has lines every 100 metres, from 100 to 300.",
        "Lines that close in a ring around a point mean a hill. The more rings, the higher it is. Lines close together mean a steep slope.",
        "Here are two hills 3 kilometres apart: the west hill rises to about 400 metres, the east hill to about 300.",
        "Between them is a pass, the lowest way over from one hill to the other.",
        "Move freely with the arrow keys: each contour height has its own sound, and L jumps to the peaks and the pass.",
      ],
      doc: docFromContours({ id: "g10-geo-contour-maps", title: "Two hills and a pass", expr: TWO_HILLS, x: [-4, 4], y: [-2.5, 2.5], levels: [100, 200, 300] }),
      practice: [
        { kind: "find", prompt: "Find the top of the higher hill.", landmark: "peak1" },
        { kind: "find", prompt: "Find the pass between the hills.", landmark: "pass2" },
      ],
    }),
    topic({
      id: "g11-chem-ammonia-shape",
      level: "grade-11-12",
      subject: "chemistry",
      title: "Shapes of molecules: ammonia",
      aliases: ["ammonia", "nh3", "lone pair", "lone pairs", "trigonal pyramidal", "molecular geometry", "electron pair repulsion", "vsepr"],
      objectives: ["Count bonding pairs and lone pairs on a central atom.", "Predict the shape and bond angle."],
      study: [
        "Electron pairs around a central atom repel each other and spread out as far as they can. This is valence shell electron pair repulsion.",
        "In ammonia, nitrogen has three single bonds to hydrogen and one lone pair: four pairs in all, so they point to the corners of a tetrahedron.",
        "A lone pair repels more strongly than a bond, so the three bonds are squeezed to about 107 degrees, less than the 109.5 of methane.",
        "We name the shape by the atoms only: a pyramid with nitrogen on top. This is trigonal pyramidal.",
      ],
      doc: docFromMolecule({
        id: "g11-chem-ammonia-shape",
        title: "Ammonia",
        atoms: [
          { id: "n", element: "N", at: [2, 2] },
          { id: "h1", element: "H", at: [0, 0.5] },
          { id: "h2", element: "H", at: [2, 0] },
          { id: "h3", element: "H", at: [4, 0.5] },
        ],
        bonds: [
          { a: "n", b: "h1" },
          { a: "n", b: "h2" },
          { a: "n", b: "h3" },
        ],
      }),
      practice: [
        { kind: "find", prompt: "Find the atom that carries the lone pair.", landmark: "n-lm" },
        { kind: "mark", prompt: "Mark the three hydrogen atoms.", landmarks: ["h1-lm", "h2-lm", "h3-lm"] },
      ],
    }),
    topic({
      id: "g12-geo-river-valley",
      level: "grade-11-12",
      subject: "geography",
      title: "Contours of a river valley",
      aliases: ["river valley", "valley", "contours pointing upstream", "rule of vs", "drainage", "gradient", "slope"],
      objectives: ["Tell a valley from a ridge on a contour map.", "Find which way a river flows."],
      study: [
        "In a valley the contour lines bend into a V. The point of each V points upstream, toward higher ground.",
        "Here the valley runs north. The contour lines at 150, 200, 250 and 300 metres each make a V pointing north.",
        "The river runs along the floor of the valley, through the points of the Vs, and flows downhill: south, out of the map at 100 metres.",
        "Upstream, 4 kilometres north, the valley floor is 300 metres high.",
      ],
      doc: docFromContours({
        id: "g12-geo-river-valley",
        title: "A river valley",
        expr: "40*x^2 + 50*y + 100",
        x: [-2, 2],
        y: [0, 5],
        levels: [150, 200, 250, 300],
        places: [
          { id: "mouth", at: [0, 0], name: "Valley floor where the river leaves the map" },
          { id: "upstream", at: [0, 4], name: "Valley floor upstream" },
        ],
      }),
      practice: [
        { kind: "find", prompt: "Find the lowest point of the valley floor.", landmark: "mouth" },
        { kind: "find", prompt: "Find the valley floor at 300 metres.", landmark: "upstream" },
      ],
    }),
  ];
}
