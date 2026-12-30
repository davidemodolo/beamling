/** One isometric block, by the centre of its top face. */
function Block({ x, y, delay }: { x: number; y: number; delay?: string }) {
  return (
    <g style={delay ? { animationDelay: delay } : undefined}>
      <path className="cube-left" d={`M${x - 6} ${y}l6 3.5v4.5l-6 -3.5z`} />
      <path className="cube-right" d={`M${x + 6} ${y}l-6 3.5v4.5l6 -3.5z`} />
      <path className="cube-top" d={`M${x} ${y - 3.5}l6 3.5l-6 3.5l-6 -3.5z`} />
    </g>
  );
}

/** A single block: it moves while something runs and stays still, lit, once it has ended. */
export function Cube({ moving }: { moving: boolean }) {
  return (
    <svg className={`cubes${moving ? " is-moving" : ""}`} viewBox="0 0 12 16" width="12" height="16" aria-hidden="true">
      <Block x={6} y={5.5} />
    </svg>
  );
}

/** Clockwise from the back, so the raised block travels around the square; drawn back to front. */
const SQUARE = [
  { x: 13, y: 8, turn: 0 },
  { x: 7, y: 11.5, turn: 3 },
  { x: 19, y: 11.5, turn: 1 },
  { x: 13, y: 15, turn: 2 },
];

/** Four blocks rising in turn while something is written; still and lit once it is done. */
export function Cubes({ moving }: { moving: boolean }) {
  return (
    <svg className={`cubes${moving ? " is-moving" : ""}`} viewBox="0 0 26 24" width="26" height="24" aria-hidden="true">
      {SQUARE.map(({ x, y, turn }) => (
        <Block key={turn} x={x} y={y} delay={`${turn * 0.25 - 1}s`} />
      ))}
    </svg>
  );
}
