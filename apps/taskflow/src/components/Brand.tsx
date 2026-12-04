import { clsx } from "clsx";

interface BrandProps {
  subtitle?: boolean;
  size?: "sm" | "md" | "lg";
}

export function Brand({ subtitle = true, size = "md" }: BrandProps) {
  return (
    <div className={clsx("brand", `brand--${size}`)}>
      <span className="brand__mark" aria-hidden="true">
        T
      </span>
      <span className="brand__text">
        <span className="brand__word">Taskflow</span>
        {subtitle ? <span className="brand__sub">Event-driven task board</span> : null}
      </span>
    </div>
  );
}
