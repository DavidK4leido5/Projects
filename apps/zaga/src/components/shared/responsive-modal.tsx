"use client";

import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";

interface ResponsiveModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function ResponsiveModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: ResponsiveModalProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn(
            "flex max-h-[min(90dvh,760px)] flex-col overflow-hidden p-0 sm:max-w-[620px]",
            className,
          )}
        >
          <DialogHeader className="shrink-0 border-b border-border/70 px-6 py-5">
            <DialogTitle className="text-[15px] font-semibold tracking-tight">{title}</DialogTitle>
            {description ? (
              <DialogDescription className="text-xs">{description}</DialogDescription>
            ) : null}
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer ? (
            <div className="shrink-0 border-t border-border/70 px-6 py-3">{footer}</div>
          ) : null}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent className={cn("max-h-[92dvh]", className)}>
        <DrawerHeader className="shrink-0 border-b border-border/70 px-5 pb-3 text-left">
          <DrawerTitle className="text-[15px] font-semibold tracking-tight">{title}</DrawerTitle>
          {description ? (
            <DrawerDescription className="text-xs">{description}</DrawerDescription>
          ) : null}
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="shrink-0 border-t border-border/70 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {footer}
          </div>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
