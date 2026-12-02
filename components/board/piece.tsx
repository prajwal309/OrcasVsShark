import type { Piece as PieceType } from "@/lib/game/types";

export function Piece({ kind }: { kind: PieceType }) {
  const size = kind === "shark" ? 58 : 50;

  return (
    <image
      href={kind === "orca" ? "/icons/orca.webp" : "/icons/shark.png"}
      x={-size / 2}
      y={-size / 2}
      width={size}
      height={size}
    />
  );
}

export function PieceIcon({ kind }: { kind: PieceType }) {
  return (
    <svg
      viewBox="-30 -30 60 60"
      width="48"
      height="48"
      aria-label={kind}
      role="img"
    >
      <Piece kind={kind} />
    </svg>
  );
}
