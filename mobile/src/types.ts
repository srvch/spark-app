// Shapes the Spark API returns. Keep these in step with server/src/modules/sparks/service.ts.

export interface SparkSummary {
  id: string;
  title: string;
  category: string;
  /** True when the host added a cover picture (Host Pro). Fetch it from /sparks/:id/cover. */
  hasCover?: boolean;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinMode: 'instant' | 'approval';
  audience?: 'everyone' | 'verified';
  skill?: 'any' | 'beginner' | 'intermediate';
  joinedCount: number;
  goingNames?: (string | null)[];
  lat: number;
  lng: number;
  distanceM: number;
}

export type MyRole = 'host' | 'admin' | 'member' | null;

export interface SparkDetail extends Omit<SparkSummary, 'distanceM'> {
  /** The host's note. The server stores it in the description field. */
  description: string;
  /** An opening question for the members only (the host's, or one picked for the category). */
  icebreaker?: string;
  /** Only the host gets this: who is joined or asking to join, and whether they came. */
  members?: { userId: string; displayName: string | null; status: string; checkedIn: boolean; noShow: boolean }[];
  address?: string;
  hostId: string;
  hostName: string | null;
  venueText?: string;
  /** Set for an online Spark: a video call. */
  format?: 'online';
  /** The video call link. Only sent to people who have joined, close to the start. */
  meetingUrl?: string;
  myStatus: 'host' | 'joined' | 'requested' | 'waitlisted' | null;
  myRole?: MyRole;
  status: 'active' | 'cancelled';
  waitlistCount?: number;
  myWaitPosition?: number;
  checkedInCount?: number;
  myCheckedIn?: boolean;
  myInterested?: boolean;
}

export interface ChatMessage {
  id: string;
  seq: number;
  /** Quick reactions: how many of each emoji, and the one this person chose. */
  reactions?: { counts: Record<string, number>; mine: string | null };
  /** How many others have read this message. */
  readCount?: number;
  userId: string;
  displayName: string | null;
  body: string;
  hidden?: boolean;
  createdAt: string;
  announcement?: boolean;
}

export interface ChatMember {
  userId: string;
  displayName: string | null;
  isHost: boolean;
  isAdmin: boolean;
  checkedIn: boolean;
  verified: boolean;
  isMe: boolean;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  sparkId: string | null;
  read: boolean;
  createdAt: string;
}

export interface BlockedPerson {
  userId: string;
  displayName: string | null;
}

/** A place from the server's search, or a pinned map spot. `name` is the short label; `label` is the full address. */
export interface Place {
  name: string;
  label: string;
  lat: number;
  lng: number;
}
