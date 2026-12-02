import {
  AlertTriangle, BarChart3, Bell, Building, Calendar, CalendarDays, CalendarRange, Check, Clock3, CreditCard, FileText, House,
  IdCard, KeyRound, LayoutGrid, LayoutTemplate, ListChecks, Megaphone, ScrollText, Settings, ShieldCheck, SlidersHorizontal, UserCheck, UserCog, Users, KeySquare, WalletCards,
} from "lucide-react";
import type { NavIcon as NavIconName } from "@/lib/auth/permissions";

const ICONS = {
  grid: LayoutGrid,
  "user-check": UserCheck,
  list: ListChecks,
  check: Check,
  "calendar-range": CalendarRange,
  alert: AlertTriangle,
  home: House,
  shield: ShieldCheck,
  calendar: Calendar,
  users: Users,
  "calendar-days": CalendarDays,
  clock: Clock3,
  key: KeySquare,
  file: FileText,
  card: CreditCard,
  "key-round": KeyRound,
  chart: BarChart3,
  layout: LayoutTemplate,
  building: Building,
  sliders: SlidersHorizontal,
  settings: Settings,
  bell: Bell,
  megaphone: Megaphone,
  "users-cog": UserCog,
  scroll: ScrollText,
  contact: IdCard,
  wallet: WalletCards,
} satisfies Record<NavIconName, unknown>;

export function NavIcon({ name, size = 18, strokeWidth = 1.8 }: { name: NavIconName; size?: number; strokeWidth?: number }) {
  const Icon = ICONS[name];
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}
