import {
  BarChart3,
  CalendarDays,
  CircleHelp,
  FlaskConical,
  Globe2,
  Handshake,
  Headphones,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Megaphone,
  Rocket,
  Shapes,
  Sparkles,
  UserRoundPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

export const boardIconMap: Record<string, LucideIcon> = {
  Rocket,
  Globe2,
  Handshake,
  Megaphone,
  Sparkles,
  Shapes,
  Headphones,
  UserRoundPlus,
  CalendarDays,
  FlaskConical,
  LayoutGrid,
  LayoutDashboard,
  Inbox,
  Users,
  BarChart3,
  CircleHelp,
};

export function getBoardIcon(name: string): LucideIcon {
  return boardIconMap[name] ?? LayoutGrid;
}
