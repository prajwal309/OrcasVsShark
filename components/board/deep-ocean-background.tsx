import { useId } from "react";

export function DeepOceanBackground() {
  const frameId = useId();

  return (
    <g className="ocean-background" aria-hidden="true" pointerEvents="none">
      <defs>
        <clipPath id={frameId}>
          <rect x="18" y="18" width="484" height="484" rx="20" />
        </clipPath>
      </defs>
      <image
        href="/backgrounds/deep-ocean-v2.webp"
        x="18"
        y="18"
        width="484"
        height="484"
        clipPath={`url(#${frameId})`}
      />
    </g>
  );
}
