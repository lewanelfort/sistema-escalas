// Tipos da Área da Presidência. Os ministérios reutilizam MinistryOut de `./admin`.

export interface VolunteerOut {
  id: number;
  full_name: string;
  phone: string | null;
  notes: string | null;
  is_active: boolean;
  points_on_date?: number; // presente quando GET /api/volunteers recebe ?date=YYYY-MM-DD
}

export interface VolunteerPayload {
  full_name: string;
  phone?: string | null;
  notes?: string | null;
  is_active: boolean;
}

export interface MinistryVolunteerOut {
  id: number;
  ministry_id: number;
  volunteer_id: number;
  volunteer: VolunteerOut;
}

export interface MinistryVolunteerPayload {
  volunteer_id: number;
}

export interface ServiceOut {
  id: number;
  title: string;
  service_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM:SS
  end_time: string | null; // HH:MM:SS
  notes: string | null;
}

export interface DailyPointsOut {
  volunteer_id: number;
  full_name: string;
  total_points: number;
}

export interface AssignmentConflict {
  ministry_id: number;
  ministry_name: string;
  role_name: string;
}

export interface RoleSuggestion {
  role_name: string;
  uses: number;
}

export interface AssignmentOut {
  id: number;
  role_name: string;
  points: number;
  service: Pick<ServiceOut, 'id' | 'title' | 'service_date'>;
  ministry: { id: number; name: string };
  volunteer: Pick<VolunteerOut, 'id' | 'full_name' | 'phone'>;
  /** Outros ministérios da pessoa neste culto (aviso, não bloqueio). */
  conflicts?: AssignmentConflict[];
}

export interface AssignmentPayload {
  service_id: number;
  ministry_id: number;
  volunteer_id: number;
  role_name: string;
  points: number; // inteiro de 1 a 3
}

export type AssignmentPoints = 1 | 2 | 3;

export interface CopyPreviousOut {
  source_service: ServiceOut | null;
  copied: number;
  skipped: number;
  program_source_service: ServiceOut | null;
  program_copied: number;
  program_skipped: number;
}
