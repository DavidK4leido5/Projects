import { forwardRef } from "react";
import { Link as RouterLink, type LinkProps } from "react-router-dom";

type AppLinkProps = Omit<LinkProps, "to"> & { href: string };

export const Link = forwardRef<HTMLAnchorElement, AppLinkProps>(function Link(
  { href, ...props },
  ref,
) {
  return <RouterLink ref={ref} to={href} {...props} />;
});
