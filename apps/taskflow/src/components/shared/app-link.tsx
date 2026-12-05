import { forwardRef } from "react";
import { Link as RouterLink, type LinkProps } from "react-router-dom";
import { useRoutePrefetch } from "@/lib/route-prefetch";

type AppLinkProps = Omit<LinkProps, "to"> & { href: string };

/**
 * Router link with intent prefetching. Hover, keyboard focus, touch start and
 * pointer down warm the destination chunk and its scoped queries; the network
 * and Save-Data guards live in the state-core prefetch module, so these handlers
 * are safe to run on every link.
 */
export const Link = forwardRef<HTMLAnchorElement, AppLinkProps>(function Link(
  { href, onPointerEnter, onPointerDown, onFocus, onTouchStart, ...props },
  ref,
) {
  const prefetch = useRoutePrefetch();
  const warm = () => prefetch(href);

  return (
    <RouterLink
      ref={ref}
      to={href}
      {...props}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        warm();
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        warm();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        warm();
      }}
      onTouchStart={(event) => {
        onTouchStart?.(event);
        warm();
      }}
    />
  );
});
