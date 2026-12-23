// Must match the FastAPI schemas in backend/app/schemas.

export type Role = "student" | "parent" | "teacher" | "admin";
export type SignupRole = Exclude<Role, "admin">;
export type ClientKind = "web" | "mobile";

export interface User {
  id: number;
  firstname: string;
  lastname: string;
  email: string;
  role: Role;
  country: string | null;
  avatar_filename: string | null;
  plan: "free" | "basic" | "pro";
  plan_expires_at: string | null;
  joined_at: string;
  timezone: string | null;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number; // seconds
}

export interface AuthResponse extends TokenPair {
  user: User;
  next: "welcome" | "home";
}

export interface LoginInput {
  email: string;
  password: string;
  remember?: boolean;
  client: ClientKind;
}

export interface RegisterInput {
  firstname: string;
  lastname: string;
  email: string;
  password: string;
  confirm_password?: string;
  role: SignupRole;
  country?: string | null;
  remember?: boolean;
  client: ClientKind;
}

export interface DashboardSection {
  key: string;
  label: string;
}

export interface Dashboard {
  greeting: string;
  role: Role;
  sections: DashboardSection[];
}

export interface Country {
  code: string;
  name: string;
}

/** What each role is called on screen. "student" is stored, "Learner" is shown. */
export const ROLE_LABELS: Record<Role, string> = {
  student: "Learner",
  parent: "Parent",
  teacher: "Teacher",
  admin: "Admin",
};

/** Each role's home page on the website: the same addresses as the old app. */
export const ROLE_HOME: Record<Role, string> = {
  student: "/dashboard",
  parent: "/parent-dashboard",
  teacher: "/teacher-dashboard",
  admin: "/admin-dashboard",
};

/** GET /api/v1/learner-shell */
export type LearnerShell = {
  user_id: number;
  firstname: string;
  lastname: string;
  email: string;
  role: Role;
  /** "/badge-dp/<id>.svg?..." on the API */
  avatar_url: string | null;
  country_name: string;
  course_ids: string[] | null;
  quote_text: string;
  quote_author: string;
};
