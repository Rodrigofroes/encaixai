import {
  ActivityIcon,
  BookOpenIcon,
  CalendarIcon,
  ClockIcon,
  ContactIcon,
  MessageCircleIcon,
  ScissorsIcon,
  SmartphoneIcon,
  TreePalmIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/types/entities/userEntity";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  /** Fica na barra inferior do celular; os outros ficam em Mais. */
  primary?: boolean;
}

export const NAVIGATION: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/conversas", label: "Conversas", icon: MessageCircleIcon, primary: true },
      { href: "/agenda", label: "Agenda", icon: CalendarIcon, primary: true },
      { href: "/clientes", label: "Clientes", icon: ContactIcon },
    ],
  },
  {
    title: "Configuração",
    items: [
      { href: "/servicos", label: "Serviços", icon: ScissorsIcon, primary: true },
      { href: "/horarios", label: "Horários", icon: ClockIcon },
      { href: "/feriados", label: "Feriados", icon: TreePalmIcon },
      { href: "/conhecimento", label: "Conhecimento", icon: BookOpenIcon },
      { href: "/whatsapp", label: "WhatsApp", icon: SmartphoneIcon },
    ],
  },
  {
    title: "Administração",
    items: [
      { href: "/usuarios", label: "Usuários", icon: UsersIcon, adminOnly: true },
      { href: "/status", label: "Status", icon: ActivityIcon },
    ],
  },
];

export function navigationFor(role: UserRole) {
  return NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.adminOnly || role === "admin"),
  }));
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
