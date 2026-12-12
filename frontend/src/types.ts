export type Role = 'ADMIN' | 'PRESIDENT';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  ministry_id: number | null;
  is_active: boolean;
  status?: 'APPROVED' | 'PENDING' | 'REJECTED';
  has_google?: boolean;
  ministry_is_coordinator?: boolean;
}

export interface Ministry {
  id: number;
  name: string;
  slug?: string | null;
  color_hex?: string | null;
  is_coordinator?: boolean;
  logo_data_url?: string | null;
}

export interface ProgramPart {
  id: number;
  service_id: number;
  name: string;
  sort_order: number;
  volunteer_id: number | null;
  volunteer_name: string | null;
  ministry_id: number | null;
  ministry_name: string | null;
  ministry_color_hex: string | null;
  notes: string | null;
}

export interface Volunteer {
  id: number;
  name: string;
}

export interface RoleAssignment {
  role: string;
  volunteers: Volunteer[];
}

export interface MinistryGroup {
  ministry_id: number;
  ministry_name: string;
  ministry_color_hex?: string | null;
  roles: RoleAssignment[];
}

export interface ScheduleEvent {
  id: number;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string | null; // HH:MM
  ministries: MinistryGroup[];
  program_parts?: ProgramPart[];
}

export interface ScheduleFilters {
  ministry_id?: number;
  date_from?: string;
  date_to?: string;
}
