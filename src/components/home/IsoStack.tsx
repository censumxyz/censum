/*
 * Isometric stack (reference: layered platform with labelled towers). Three slabs = the three reads of a reading (pool price
 * history, Chainlink USD feed, the recorder's Reading event); the towers on top = the recorder's pools, height = USDG held
 * right now (read from the chain by the page; a pool that could not be read gets the minimum height and "—"). Pure SVG.
 */

const C = Math.cos(Math.PI / 6);
const S = Math.sin(Math.PI / 6);
const iso = (x: number, y: number, z: number) => [(x - y) * C, (x + y) * S - z] as const;
const face = (list: (readonly [number, number])[]) => `M${list.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join("L")}Z`;

function Box({ x, y, z, w, d, h, top, left, right, stroke }: { x: number; y: number; z: number; w: number; d: number; h: number; top: string; left: string; right: string; stroke: string }) {
  const t = [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)];
  const l = [iso(x, y + d, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x, y + d, z)];
  const r = [iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x + w, y, z)];
  return (
    <g stroke={stroke} strokeWidth={0.8}>
      <path d={face(l)} fill={left} />
      <path d={face(r)} fill={right} />
      <path d={face(t)} fill={top} />
    </g>
  );
}

export type Tower = { label: string; usdg: number | null };

export function IsoStack({ towers }: { towers: Tower[] }) {
  const SIZE = 300;
  const T = 16;
  const GAP = 30;
  const max = Math.max(1, ...towers.map((t) => t.usdg ?? 0));
  const slabs = ["Pool · price history", "Feed · Chainlink USD", "Recorder · Reading"];
  const topZ = 2 * (T + GAP) + T;
  // towers placed on a 3 x 2 grid on the top slab, back to front so nearer towers paint last
  const spots = [
    [40, 40],
    [130, 40],
    [220, 40],
    [60, 160],
    [170, 170],
  ];
  const order = towers.map((t, i) => ({ t, i, s: spots[i % spots.length] })).sort((a, b) => a.s[0] + a.s[1] - (b.s[0] + b.s[1]));
  return (
    <svg viewBox="-290 -320 580 640" className="mx-auto block h-auto w-full max-w-[620px]" role="img" aria-label="Three layers: pool price history, Chainlink USD feed, recorder Reading; towers are the recorder's pools sized by USDG held">
      {slabs.map((name, k) => {
        const z = k * (T + GAP);
        const shade = 0.1 + k * 0.05;
        const [lx, ly] = iso(0, SIZE, z + T / 2);
        return (
          <g key={name}>
            <Box x={0} y={0} z={z} w={SIZE} d={SIZE} h={T} top={`rgba(10,10,10,${shade})`} left={`rgba(10,10,10,${shade + 0.08})`} right={`rgba(10,10,10,${shade + 0.04})`} stroke="rgba(10,10,10,0.18)" />
            <text x={lx + 18} y={ly + 4} transform={`rotate(30 ${lx + 18} ${ly + 4})`} fontSize={11} letterSpacing={0.6} fill="rgba(10,10,10,0.62)">
              {name}
            </text>
          </g>
        );
      })}
      {order.map(({ t, i, s }) => {
        const h = 26 + ((t.usdg ?? 0) / max) * 190;
        const w = 40;
        const shade = 0.92 - i * 0.12;
        const [fx, fy] = iso(s[0] + w / 2, s[1] + w, topZ + h / 2);
        return (
          <g key={t.label} className="cs-tower" style={{ transitionDelay: `${300 + i * 120}ms` }}>
            <Box x={s[0]} y={s[1]} z={topZ} w={w} d={w} h={h} top={`rgba(10,10,10,${shade - 0.25})`} left={`rgba(10,10,10,${shade})`} right={`rgba(10,10,10,${shade - 0.12})`} stroke="rgba(255,255,255,0.25)" />
            <text x={fx} y={fy + 4} transform={`rotate(-90 ${fx} ${fy + 4})`} fontSize={10.5} textAnchor="middle" fill="#fafafa">
              {t.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
