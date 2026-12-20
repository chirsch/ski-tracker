import "server-only";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import type { ChallengeRow, PlayerRow } from "./challenges";
import {
  DEFAULT_VISIBILITY,
  parseVisibility,
  type FriendshipRow,
  type Visibility,
} from "./friends";

type Name = { user_id: string; display_name: string };

export interface SocialBasics {
  me: string;
  names: Name[];
  friendships: FriendshipRow[];
  visibility: Visibility;
}

/**
 * The caller's id, every member's display name, the caller's friendships and
 * their sharing setting. Null when signed out or the tables can't be read.
 */
export async function loadSocial(): Promise<SocialBasics | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const ski = (await createClient()).schema("ski");
  const [names, friendships, sharing] = await Promise.all([
    ski.from("profiles").select("user_id, display_name"),
    ski
      .from("friendships")
      .select("requester, addressee, status, created_at")
      .order("created_at", { ascending: false }),
    ski
      .from("sharing")
      .select("season_visibility")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  if (friendships.error) {
    console.error("friendships failed:", friendships.error.message);
    return null;
  }
  if (names.error) console.error("profiles failed:", names.error.message);
  if (sharing.error) console.error("sharing failed:", sharing.error.message);
  return {
    me: user.id,
    names: (names.data ?? []) as Name[],
    friendships: (friendships.data ?? []) as FriendshipRow[],
    visibility:
      parseVisibility(sharing.data?.season_visibility) ?? DEFAULT_VISIBILITY,
  };
}

/** Someone's sharing setting (members read everyone's). */
export async function loadVisibilityOf(userId: string): Promise<Visibility> {
  const { data } = await (
    await createClient()
  )
    .schema("ski")
    .from("sharing")
    .select("season_visibility")
    .eq("user_id", userId)
    .maybeSingle();
  return parseVisibility(data?.season_visibility) ?? DEFAULT_VISIBILITY;
}

export interface ChallengeList {
  challenges: ChallengeRow[];
  players: PlayerRow[];
}

const CHALLENGE_COLUMNS =
  "id, created_by, title, metric, mountain_id, starts_on, ends_on";

/** Every challenge the caller is in or invited to, with each roster. */
export async function loadChallenges(): Promise<ChallengeList | null> {
  const ski = (await createClient()).schema("ski");
  const [c, p] = await Promise.all([
    ski
      .from("challenges")
      .select(CHALLENGE_COLUMNS)
      .order("ends_on", { ascending: false }),
    ski.from("challenge_players").select("challenge_id, user_id, status"),
  ]);
  if (c.error || p.error) {
    console.error("challenges failed:", (c.error ?? p.error)!.message);
    return null;
  }
  return {
    challenges: (c.data ?? []) as ChallengeRow[],
    players: (p.data ?? []) as PlayerRow[],
  };
}

export interface ChallengeDetail {
  challenge: ChallengeRow;
  players: PlayerRow[];
  standings: { user_id: string; score: number; last_day: string | null }[];
}

/** One challenge, its roster and its standings, or null if not visible. */
export async function loadChallenge(
  id: number,
): Promise<ChallengeDetail | null> {
  const supabase = await createClient();
  const ski = supabase.schema("ski");
  const [c, p, s] = await Promise.all([
    ski.from("challenges").select(CHALLENGE_COLUMNS).eq("id", id).maybeSingle(),
    ski
      .from("challenge_players")
      .select("challenge_id, user_id, status")
      .eq("challenge_id", id),
    ski.rpc("challenge_standings", { p_challenge: id }),
  ]);
  if (c.error) console.error("challenge failed:", c.error.message);
  if (p.error) console.error("challenge players failed:", p.error.message);
  if (s.error) console.error("challenge standings failed:", s.error.message);
  if (!c.data) return null;
  return {
    challenge: c.data as ChallengeRow,
    players: (p.data ?? []) as PlayerRow[],
    standings: (s.data ?? []) as ChallengeDetail["standings"],
  };
}
