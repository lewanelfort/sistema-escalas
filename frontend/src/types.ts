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
}

export interface Ministry {
  id: number;
  name: string;
  color_hex?: string | null;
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
}

export interface ScheduleFilters {
  ministry_id?: number;
  date_from?: string;
  date_to?: string;
}
