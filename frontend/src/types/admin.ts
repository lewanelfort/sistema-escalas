export type AdminRole = 'ADMIN' | 'PRESIDENT' | 'VOLUNTEER';

export interface MinistryOut {
  id: number;
  name: string;
  slug: string | null;
  description: string | null;
  color_hex: string | null;
  is_active: boolean;
  is_coordinator: boolean;
  logo_data_url: string | null;
}

export interface MinistryPayload {
  name: string;
  description?: string | null;
  color_hex?: string | null;
  is_active?: boolean;
  is_coordinator?: boolean;
  logo_data_url?: string | null;
}

export interface UserOut {
  id: number;
  name: string;
  email: string;
  role: AdminRole;
  ministry_id: number | null;
  is_active: boolean;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  has_google: boolean;
}

export interface UserCreatePayload {
  name: string;
  email: string;
  password: string;
  role: AdminRole;
  ministry_id: number | null;
  is_active: boolean;
}

export interface UserUpdatePayload {
  name?: string;
  email?: string;
  password?: string;
  role?: AdminRole;
  ministry_id?: number | null;
  is_active?: boolean;
}

export interface ServiceEventOut {
  id: number;
  title: string;
  service_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM:SS
  end_time: string | null;
  notes: string | null;
}

export interface ServiceEventPayload {
  title: string;
  service_date: string;
  start_time: string;
  end_time: string | null;
  notes?: string | null;
}

export interface ServiceEventBatchPayload {
  title: string;
  weekdays: number[]; // 0=segunda ... 5=sábado, 6=domingo
  year: number;
  month: number;
  start_time: string;
  end_time: string | null;
  notes?: string | null;
}

export interface ServiceEventBatchOut {
  created: ServiceEventOut[];
  skipped_dates: string[];
  created_count: number;
  skipped_count: number;
}

export interface VolunteerOut {
  id: number;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  notes: string | null;
  is_active: boolean;
}

export interface VolunteerPayload {
  full_name: string;
  phone?: string | null;
  avatar_url?: string | null;
  notes?: string | null;
  is_active?: boolean;
}

export interface MinistryVolunteerLink {
  id: number;
  ministry_id: number;
  volunteer_id: number;
  volunteer: VolunteerOut;
}