const RAYS = Array.from({ length: 16 }, (_, k) => {
  const angle = ((k * 22.5 - 90) * Math.PI) / 180;
  const outer = k % 2 === 0 ? 13 : 11;
  return {
    x1: 14 + Math.cos(angle) * 6,
    y1: 14 + Math.sin(angle) * 6,
    x2: 14 + Math.cos(angle) * outer,
    y2: 14 + Math.sin(angle) * outer,
  };
});

export function Sunburst() {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      className="block size-[27px] shrink-0"
    >
      {RAYS.map((ray, index) => (
        <line key={index} x1={ray.x1} y1={ray.y1} x2={ray.x2} y2={ray.y2} />
      ))}
    </svg>
  );
}
