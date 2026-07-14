"use server";

// Auth server actions. All validation is server-side; no secrets touch the
// client. Errors are returned as messages, never thrown HTML.
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export interface AuthState {
  error: string | null;
  notice: string | null;
}

function validEmail(v: unknown): v is string {
  return typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Authentication is not configured on this deployment.", notice: null };
  const email = formData.get("email");
  const password = formData.get("password");
  if (!validEmail(email) || typeof password !== "string" || password.length < 8) {
    return { error: "Enter a valid email and a password of at least 8 characters.", notice: null };
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Sign-in failed: " + error.message, notice: null };
  redirect("/");
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Authentication is not configured on this deployment.", notice: null };
  const email = formData.get("email");
  const password = formData.get("password");
  if (!validEmail(email) || typeof password !== "string" || password.length < 8) {
    return { error: "Enter a valid email and a password of at least 8 characters.", notice: null };
  }
  const { error } = await supabase.auth.signUp({ email, password });
  if (error) return { error: "Sign-up failed: " + error.message, notice: null };
  return { error: null, notice: "Check your inbox to confirm your email, then sign in." };
}

export async function requestPasswordReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Authentication is not configured on this deployment.", notice: null };
  const email = formData.get("email");
  if (!validEmail(email)) return { error: "Enter a valid email address.", notice: null };
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) return { error: "Reset failed: " + error.message, notice: null };
  return { error: null, notice: "If that address has an account, a reset link is on its way." };
}

export async function signOut(): Promise<void> {
  const supabase = await supabaseServer();
  if (supabase) await supabase.auth.signOut();
  redirect("/login");
}
