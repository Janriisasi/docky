// Profile avatars: DiceBear "Jonna" (CC0, no attribution needed), served by the DiceBear HTTP API.
// The same seed always draws the same face, so a person looks identical everywhere.
//
// Privacy note: the seed is part of the image URL and is sent to api.dicebear.com. It is a random
// id (the person's user id, or the random seed they chose), never their name or email.
const BASE = "https://api.dicebear.com/11.x/jonna/svg";

/** Which seed to draw for a person: the one they picked, else their user id. */
export const avatarSeed = (p) => p?.avatar_seed || p?.id || "";

export const avatarUrl = (seed) => `${BASE}?seed=${encodeURIComponent(seed)}`;

/** A short random seed for the "Shuffle" picker. Letters, digits and dashes only (see migration 0012). */
export const randomSeed = () =>
  crypto.randomUUID().replace(/-/g, "").slice(0, 12);

export const SEED_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
